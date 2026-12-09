import { assertNotNamespaceDeclaration } from './assert-not-namespace-declaration'
import { toFullAttributeArray } from './converter'

import { isNamespaceAllowedByWildcard, orderAttributesBySequence } from '@/utils'
import { withCanonicalQNameValues } from '@/utils/qname-definition'
import { storedNamespaceLookup } from '@/utils/qname-value'
import { childNamespaceOf, isDeclaredIn, resolveDefinition } from '@/utils/resolve-definition'
import { withCanonicalXsiType } from '@/utils/xsi-type'

import type {
	AnyDialecteConfig,
	AttributeInputOf,
	ElementsOf,
	Namespace,
	RawRecord,
	AttributesValueObjectOf,
	TransactionHooks,
} from '@/types'
import type { ResolvableRecord } from '@/utils/resolve-definition'
import type { NamespaceLookup } from '@/utils/xsi-type'

/**
 * The raw record core stores for an element input. A record of a tag the dialecte does not declare, or in a
 * namespace that tag is not declared in (a vendor or dialecte-namespace homonym), returns early: only an id, the attribute array (xsi:type in stored form) and empty
 * fields are filled in, nothing else touched, no hook run. A schema element gets canonical attribute names, xsi:type
 * and order, its namespace resolved, then the `afterStandardizedRecord` hook applied; for it, an unqualified
 * attribute the schema does not declare is dropped (unless its attribute wildcard admits no-namespace attributes),
 * and so is a schema attribute without a value (an empty one is kept only where a `default` or `fixed` is declared).
 * xsi:type and every QName-typed value (attribute or text) are stored in the engine table's form; a QName-typed
 * value is read with `namespaceOf`: the element's in-scope bindings on import, the engine table (the default) on a
 * write. A value already in stored form is read once only: never again with a document's bindings.
 *
 * @internal record normalization of every record core stores (import, create, clone, update)
 */
export function standardizeRecord<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
>(params: {
	dialecteConfig: GenericConfig
	hooks?: TransactionHooks<GenericConfig>
	/** The namespaces in scope where a parsed element stands; absent, the engine table (`storedNamespaceLookup`). */
	namespaceOf?: NamespaceLookup
	/** The parent record, when the caller holds it (an import's open parent): a vendor parent holds wildcard content. */
	parentRecord?: ResolvableRecord
	record: {
		tagName: GenericElement
		attributes?:
			| Partial<AttributesValueObjectOf<GenericConfig, GenericElement>>
			| AttributeInputOf<GenericConfig, GenericElement>[]
	} & Omit<Partial<RawRecord<GenericConfig, GenericElement>>, 'attributes'>
}): RawRecord<GenericConfig, GenericElement> {
	const { dialecteConfig, hooks, parentRecord, record } = params
	const { id, tagName, attributes, namespace, value } = record

	const recordId = id ?? crypto.randomUUID()

	// xsi:type read as stored: a parsed element's was resolved with its in-scope bindings when its tag opened
	const attributesArray = canonicalXsiTypeOf({
		dialecteConfig,
		attributes: attributes ? toFullAttributeArray({ tagName, attributes, dialecteConfig }) : [],
	})

	const inputRecord: RawRecord<GenericConfig, GenericElement> = {
		id: recordId,
		tagName,
		attributes: attributesArray,
		namespace: namespace ?? {
			prefix: 'prefixNeededForNotSupportedNamespace',
			uri: 'uriNeededForNotSupportedNamespace',
		},
		value: value ?? '',
		parent: record.parent ?? null,
		children: record.children ?? [],
	}

	// Standardize only the dialecte's elements: a known tag with no namespace yet (created, its parent decides it),
	// or in a namespace that tag is declared in. A homonym in any other namespace - foreign, or a dialecte namespace
	// the tag is not declared in - has no definition (`resolveDefinition`) and is kept verbatim.
	const isDialecteElement =
		dialecteConfig.elements.includes(tagName) &&
		(namespace === undefined ||
			isDeclaredIn({ dialecteConfig, tagName, namespaceUri: namespace.uri }))

	if (!isDialecteElement) return inputRecord

	// as declared under this parent: a homonym's attributes differ from one parent to another; the namespace as
	// given - a created record has none yet, its parent decides it
	const definition = resolveDefinition({
		dialecteConfig,
		record: { ...inputRecord, namespace },
		parentRecord,
	})
	const standardAttributeNames = definition?.attributes.sequence ?? []

	// Keep provided attributes only — the store stays faithful to the source, with one
	// normalization: an undefined or null value on a schema-managed attribute is dropped,
	// and so is an empty ('') one unless the attribute's definition declares a `default` or
	// a `fixed` value. Where nothing is declared an empty carries no authored information;
	// where a default or fixed value is declared the empty overrides it, so it is kept and
	// read and exported as written.
	// Schema-sequence attributes kept by that rule, plus any qualified
	// attribute (foreign-namespace; a record holds no xmlns/xmlns:* declaration), are retained; unqualified
	// non-schema attributes are dropped, unless the element's attribute wildcard allows
	// attributes in no namespace (`##any`, `##local`). Missing required/fixed/default attributes are
	// NOT synthesized here: schema values are materialized on export (required + fixed)
	// and surfaced on read (getAttribute/getAttributes effective view).
	const allowsUnqualified = isNamespaceAllowedByWildcard({
		wildcard: definition?.attributes.any,
		namespaceUri: '',
	})
	const keptAttributes = attributesArray.filter((attribute) => {
		const isSchemaAttribute = standardAttributeNames.includes(attribute.name)
		const isQualifiedExtra = 'namespace' in attribute && attribute.namespace != null
		if (!isSchemaAttribute && !isQualifiedExtra && !allowsUnqualified) return false

		if (!isSchemaAttribute) return true
		if (attribute.value === undefined || attribute.value === null) return false
		if (attribute.value !== '') return true

		const details = definition?.attributes.details[attribute.name]
		return details?.default !== undefined || details?.fixed !== undefined
	})

	// Two-rule convention: a default-namespace attribute is stored bare (no
	// namespace object). A caller may pass the default namespace explicitly (e.g.
	// a parsed record keyed by local name + default namespace); drop it so created
	// and imported forms of the same attribute are byte-identical. A prefixed name in the
	// default namespace's URI (`d:foo` with d bound to it) is another attribute: an
	// unprefixed attribute is in no namespace, so it keeps its namespace.
	const defaultNamespaceUri = dialecteConfig.namespaces.default.uri
	const canonicalAttributes = keptAttributes.map((attribute) => {
		if (
			'namespace' in attribute &&
			attribute.namespace?.uri === defaultNamespaceUri &&
			!attribute.namespace.prefix
		) {
			const { namespace: _defaultNamespace, ...bare } = attribute
			return bare as typeof attribute
		}
		return attribute
	})

	let standardizedRecord: RawRecord<GenericConfig, GenericElement> = {
		...inputRecord,
		namespace:
			childNamespaceOf({ dialecteConfig, tagName, namespace, definition }) ?? inputRecord.namespace,
		attributes: orderAttributesBySequence(canonicalAttributes, standardAttributeNames),
	}
	standardizedRecord = withCanonicalQNameValues({
		dialecteConfig,
		record: standardizedRecord,
		namespaceOf: function namespacesInScope() {
			return params.namespaceOf ?? storedNamespaceLookup({ dialecteConfig })
		},
		// the import's values are the file's: read lexically, with its bindings
		lexicalOnly: params.namespaceOf !== undefined,
	})

	if (hooks?.afterStandardizedRecord) {
		standardizedRecord = hooks.afterStandardizedRecord({
			record: standardizedRecord,
		})
		// The hook may append or move attributes (e.g. enforce a `uuid`), so
		// re-apply canonical ordering to keep records order-comparable regardless
		// of where the hook placed things. See [[attribute-rules]].
		// the hook may also set xsi:type: stored canonical like any other
		for (const attribute of standardizedRecord.attributes) {
			assertNotNamespaceDeclaration({ attribute, tagName })
		}
		// and QName values: a hook authors them as a write does, read with the engine table, typed by the definition
		// that applies once the hook ran (it may name another type with xsi:type)
		standardizedRecord = withCanonicalQNameValues({
			dialecteConfig,
			record: {
				...standardizedRecord,
				attributes: orderAttributesBySequence(
					canonicalXsiTypeOf({ dialecteConfig, attributes: standardizedRecord.attributes }),
					standardAttributeNames,
				),
			},
			namespaceOf: function engineTable() {
				return storedNamespaceLookup({ dialecteConfig })
			},
			lexicalOnly: false,
		})
	}

	return standardizedRecord
}

/** The attributes with their xsi:type value in the form core stores, read as a stored value is (see `xsi-type`). */
function canonicalXsiTypeOf<
	GenericAttribute extends { name: string; value: unknown; namespace?: Namespace },
>(params: {
	dialecteConfig: AnyDialecteConfig
	attributes: GenericAttribute[]
}): GenericAttribute[] {
	const { dialecteConfig, attributes } = params
	return withCanonicalXsiType({
		dialecteConfig,
		attributes,
		namespaceOf: storedNamespaceLookup({ dialecteConfig }),
	})
}

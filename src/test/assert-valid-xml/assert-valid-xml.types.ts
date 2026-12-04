import type { XmlElement } from '../xml'
import type { AnyDefinition, AnyDialecteConfig, AnyTypes, ResolvedDefinition } from '@/types'
import type { AdmittingParent } from '@/utils/is-child-admitted.types'

/** One XML string to validate, how it is named in the messages and how strict the validation is. */
export type AssertValidXmlParams = {
	xml: string
	/** Names the XML in the messages. Default `'test XML'`. */
	label?: string
	/**
	 * Also require every schema-required attribute to be present. Default `true`;
	 * minimal fixtures legitimately omit required attributes (a bare `<SCL>` without
	 * `version`/`revision`/`release`) and pass `false`.
	 */
	requireComplete?: boolean
}

export type CreateXmlSchemaAssertionsParams = {
	/** The dialecte's generated element definitions, keyed by local name. */
	definition: AnyDefinition
	/** The types its elements may take with xsi:type: the `TYPES` generated beside the definition. */
	types: AnyTypes
	/** The dialecte's declared namespaces; their URIs form the "known" set. */
	namespaces: AnyDialecteConfig['namespaces']
	/** Names the schema in violation messages ("not valid TestDialecte"). Default `'XML'`. */
	schemaName?: string
	/** The dialecte's wildcard holders (its config's `wildcardHolders`); none by default. */
	wildcardHolders?: AnyDialecteConfig['wildcardHolders']
}

/**
 * A parent element as the containment check reads it: its local name, its definition and, built once for all its
 * children, the view the admission rule takes (its namespace and attributes by stored name).
 */
export type CheckedParent = {
	localName: string
	admitting: AdmittingParent
	definition: ResolvedDefinition | undefined
}

export type CollectElementViolationsParams = {
	element: XmlElement
	/** The parent element's definition as it applies there; `undefined` at the root or under a foreign element. */
	parent: CheckedParent | undefined
	requireComplete: boolean
}

export type CollectAttributeViolationsParams = {
	element: XmlElement
	elementDefinition: ResolvedDefinition
	requireComplete: boolean
}

export type DescribeInvalidXmlParams = {
	xml: string
	label: string
	requireComplete: boolean
}

export type XmlSchemaTestCase = { sourceXml: string; targetXml?: string }

export type AssertValidXmlTestCasesParams = {
	testCases: Record<string, XmlSchemaTestCase>
}

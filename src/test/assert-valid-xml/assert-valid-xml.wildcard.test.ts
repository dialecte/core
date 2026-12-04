import { DIALECTE_TEST_NAMESPACES, XMLNS_DEFAULT_NAMESPACE } from '../constant'
import { DEFINITION, TYPES } from '../generated/definition.generated'
import { createXmlSchemaAssertions } from './assert-valid-xml'

import { describe, expect, it } from 'vitest'

import type { WildcardHolder } from '@/types'

const { assertValidXml } = createXmlSchemaAssertions({
	definition: DEFINITION,
	types: TYPES,
	namespaces: DIALECTE_TEST_NAMESPACES,
	schemaName: 'TestDialecte',
})

const XMLNS_EXT = `xmlns:ext="${DIALECTE_TEST_NAMESPACES.ext.uri}"`
const VENDOR_URI = 'http://vendor.example/elements'

/** The message of the first violation set, or '' when the XML is valid. */
function messageOf(params: { xml: string; assert?: typeof assertValidXml }): string {
	const { xml, assert = assertValidXml } = params
	try {
		assert({ xml, label: 'snippet', requireComplete: false })
	} catch (error) {
		return (error as Error).message
	}
	return ''
}

/** Schema assertions knowing wildcard holders. */
function holderAssertions(holders: readonly WildcardHolder[]): typeof assertValidXml {
	return createXmlSchemaAssertions({
		definition: DEFINITION,
		types: TYPES,
		namespaces: DIALECTE_TEST_NAMESPACES,
		schemaName: 'TestDialecte',
		wildcardHolders: holders,
	}).assertValidXml
}

const ext = DIALECTE_TEST_NAMESPACES.ext
const onH = holderAssertions([
	{ tagName: 'CC_2', namespace: ext, when: { attribute: 'bCC_2', value: 'h' } },
])
const onQualifiedH = holderAssertions([
	{ tagName: 'CC_2', namespace: ext, when: { attribute: 'ext:cCC_2', value: 'h' } },
])

type RefusedRow = { xml: string; assert?: typeof assertValidXml; expected: string }

// CC_2 is an ##other wildcard parent that declares CCC_1, CCC_2 and CCC_3 only; BB_3 (ext) lists B only.
const refusedRows: Record<string, RefusedRow> = {
	'a same-namespace element the wildcard parent does not declare → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c"><AA_1 aAA_1="a" /></CC_2>
				</C>
			</Root>
		`,
		expected: '[containment] <AA_1> is not a valid child of <CC_2>',
	},
	'the same element under another prefix bound to the default namespace → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c">
						<x:AA_1 xmlns:x="${DIALECTE_TEST_NAMESPACES.default.uri}" aAA_1="a" />
					</CC_2>
				</C>
			</Root>
		`,
		expected: '[containment] <AA_1> is not a valid child of <CC_2>',
	},
	'an ext element the wildcard parent does not declare, no holder → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" bCC_2="h"><ext:BB_3 ext:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
		expected: '[containment] <BB_3> is not a valid child of <CC_2>',
	},
	'an ext element under CC_2 whose bCC_2 is not the holder value → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" bCC_2="x"><ext:BB_3 ext:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
		assert: onH,
		expected: '[containment] <BB_3> is not a valid child of <CC_2>',
	},
	'a known ext element BB_3 does not list, under a BB_3 the holder holds → containment (nothing inherited)':
		{
			xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" bCC_2="h">
						<ext:BB_3 ext:aBB_3="b"><ext:AAA_3 ext:aAAA_3="a" /></ext:BB_3>
					</CC_2>
				</C>
			</Root>
		`,
			assert: onH,
			expected: '[containment] <AAA_3> is not a valid child of <BB_3>',
		},
	'a holder on the qualified ext:cCC_2, the document binding another prefix to ext, another value → containment':
		{
			xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" xmlns:e="${ext.uri}" e:cCC_2="x"><e:BB_3 e:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
			assert: onQualifiedH,
			expected: '[containment] <BB_3> is not a valid child of <CC_2>',
		},
}

type AcceptedRow = { xml: string; assert?: typeof assertValidXml }

const acceptedRows: Record<string, AcceptedRow> = {
	'an ext element under CC_2 whose bCC_2 is the holder value → accepted': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" bCC_2="h"><ext:BB_3 ext:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
		assert: onH,
	},
	'a holder on the qualified ext:cCC_2, the document binding another prefix to ext, the holder value → accepted':
		{
			xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c" xmlns:e="${ext.uri}" e:cCC_2="h"><e:BB_3 e:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
			assert: onQualifiedH,
		},
	'a Vendor element under the wildcard parent → accepted': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c"><v:Vendor xmlns:v="${VENDOR_URI}" /></CC_2>
				</C>
			</Root>
		`,
	},
}

describe('createXmlSchemaAssertions › assertValidXml - a wildcard parent refuses', () => {
	for (const [name, row] of Object.entries(refusedRows)) {
		it(name, () => {
			expect(messageOf({ xml: row.xml, assert: row.assert })).toContain(row.expected)
		})
	}
})

describe('createXmlSchemaAssertions › assertValidXml - a wildcard parent admits', () => {
	for (const [name, row] of Object.entries(acceptedRows)) {
		it(name, () => {
			expect(messageOf({ xml: row.xml, assert: row.assert })).toBe('')
		})
	}
})

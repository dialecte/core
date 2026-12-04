import { DIALECTE_TEST_NAMESPACES, XMLNS_DEFAULT_NAMESPACE } from '../constant'
import { DEFINITION, TYPES } from '../generated/definition.generated'
import { createXmlSchemaAssertions } from './assert-valid-xml'

import { describe, expect, it } from 'vitest'

const { assertValidXml } = createXmlSchemaAssertions({
	definition: DEFINITION,
	types: TYPES,
	namespaces: DIALECTE_TEST_NAMESPACES,
	schemaName: 'TestDialecte',
})

const XMLNS_EXT = `xmlns:ext="${DIALECTE_TEST_NAMESPACES.ext.uri}"`

function messageOf(xml: string): string {
	try {
		assertValidXml({ xml, label: 'snippet', requireComplete: false })
	} catch (error) {
		return (error as Error).message
	}
	return ''
}

// CC_2 is an ##other wildcard parent that declares CCC_1, CCC_2 and CCC_3 only.
const refusedRows: Record<string, { xml: string }> = {
	'a same-namespace element the wildcard parent does not declare → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
				<C aC="c">
					<CC_2 aCC_2="c"><AA_1 aAA_1="a" /></CC_2>
				</C>
			</Root>
		`,
	},
	'the same element under another prefix bound to the default namespace → containment': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
				<C aC="c">
					<CC_2 aCC_2="c">
						<x:AA_1 xmlns:x="${DIALECTE_TEST_NAMESPACES.default.uri}" aAA_1="a" />
					</CC_2>
				</C>
			</Root>
		`,
	},
}

const acceptedRows: Record<string, { xml: string }> = {
	'an ext-namespace element the wildcard parent does not declare → accepted': {
		xml: /* xml */ `
			<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT} root="1">
				<C aC="c">
					<CC_2 aCC_2="c"><ext:BB_3 ext:aBB_3="b" /></CC_2>
				</C>
			</Root>
		`,
	},
}

describe('createXmlSchemaAssertions › assertValidXml - a wildcard parent refuses', () => {
	for (const [name, row] of Object.entries(refusedRows)) {
		it(name, () => {
			expect(messageOf(row.xml)).toContain('[containment] <AA_1> is not a valid child of <CC_2>')
		})
	}
})

describe('createXmlSchemaAssertions › assertValidXml - a wildcard parent admits', () => {
	for (const [name, row] of Object.entries(acceptedRows)) {
		it(name, () => {
			expect(messageOf(row.xml)).toBe('')
		})
	}
})

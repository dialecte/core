import { DIALECTE_TEST_NAMESPACES, XMLNS_DEFAULT_NAMESPACE } from '../constant'
import { DEFINITION, TYPES } from '../generated/definition.generated'
import { createXmlSchemaAssertions } from './assert-valid-xml'

import { describe, expect, it } from 'vitest'

const { assertValidXml, assertValidXmlTestCases } = createXmlSchemaAssertions({
	definition: DEFINITION,
	types: TYPES,
	namespaces: DIALECTE_TEST_NAMESPACES,
	schemaName: 'TestDialecte',
})

const VENDOR_URI = 'http://vendor.example/private-elements'
const XMLNS_VENDOR_NAMESPACE = `xmlns:vendor="${VENDOR_URI}"`

function captureErrorMessage(run: () => void): string {
	try {
		run()
	} catch (error) {
		return (error as Error).message
	}
	return ''
}

describe('createXmlSchemaAssertions › assertValidXml', () => {
	describe('accepts', () => {
		it('a structurally valid snippet', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A aA="VALID">
						<AA_1 aAA_1="v1" />
					</A>
				</Root>
			`
			expect(() => assertValidXml({ xml, label: 'snippet', requireComplete: false })).not.toThrow()
		})

		it("a required attribute of a dialecte namespace, under another prefix than the dialecte's", () => {
			const xml = /* xml */ `<x:DD_3 xmlns:x="${DIALECTE_TEST_NAMESPACES.ext.uri}" x:aDD_3="v" />`
			expect(() => assertValidXml({ xml, label: 'snippet', requireComplete: true })).not.toThrow()
		})

		it('a foreign-namespace element whose local name collides with a schema element', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_VENDOR_NAMESPACE} root="1">
					<A aA="VALID">
						<vendor:AA_1 vendor:anything="1" />
					</A>
				</Root>
			`
			expect(() => assertValidXml({ xml, label: 'snippet', requireComplete: false })).not.toThrow()
		})

		it('a document in no namespace, for a schema that declares none', () => {
			const NO_NAMESPACE = { prefix: '', uri: '' }
			const { assertValidXml: assertValidPlainXml } = createXmlSchemaAssertions({
				definition: {
					Plain: {
						tag: 'Plain',
						namespace: NO_NAMESPACE,
						parents: [],
						attributes: { sequence: ['name'], details: { name: {} } },
						children: { sequence: ['Leaf'], details: {} },
					},
					Leaf: {
						tag: 'Leaf',
						namespace: NO_NAMESPACE,
						parents: ['Plain'],
						attributes: { sequence: [], details: {} },
						children: { sequence: [], details: {} },
					},
				},
				types: {},
				namespaces: { default: NO_NAMESPACE },
				schemaName: 'Plain',
			})
			const xml = /* xml */ `
				<Plain name="p">
					<Leaf />
				</Plain>
			`

			expect(() =>
				assertValidPlainXml({ xml, label: 'snippet', requireComplete: false }),
			).not.toThrow()
		})
	})

	describe('a tag declared in two namespaces', () => {
		const NO_NAMESPACE = { prefix: '', uri: '' }
		function leafIn(uri: string) {
			return {
				namespace: { prefix: uri ? 'b' : '', uri },
				attributes: { sequence: [], details: {} },
				children: { sequence: [], details: {} },
			}
		}
		const { assertValidXml: assertValidTwoNamespaces } = createXmlSchemaAssertions({
			definition: {
				Plain: {
					tag: 'Plain',
					namespace: NO_NAMESPACE,
					parents: [],
					attributes: { sequence: [], details: {} },
					// Plain holds the second way only
					children: { sequence: ['Leaf'], details: { Leaf: { declarations: { 'urn:b': ['2'] } } } },
				},
				Leaf: {
					...leafIn(''),
					tag: 'Leaf',
					parents: ['Plain'],
					// the first one global: the only one a document may start with
					declarations: { '1': { ...leafIn(''), global: true }, '2': leafIn('urn:b') },
				},
			},
			types: {},
			namespaces: { default: NO_NAMESPACE, b: { prefix: 'b', uri: 'urn:b' } },
			schemaName: 'Plain',
		})

		it('accepts it in the namespace its parent holds it in', () => {
			const xml = /* xml */ `
				<Plain xmlns:b="urn:b">
					<b:Leaf />
				</Plain>
			`
			expect(() =>
				assertValidTwoNamespaces({ xml, label: 'snippet', requireComplete: false }),
			).not.toThrow()
		})

		it('accepts it at the root in the namespace of its global declaration only', () => {
			expect(() =>
				assertValidTwoNamespaces({ xml: '<Leaf />', label: 'snippet', requireComplete: false }),
			).not.toThrow()
			const message = captureErrorMessage(() =>
				assertValidTwoNamespaces({
					xml: '<b:Leaf xmlns:b="urn:b" />',
					label: 'snippet',
					requireComplete: false,
				}),
			)
			expect(message).toContain('[namespace] <b:Leaf>: is in urn:b')
		})

		it('refuses it in any namespace where a wildcard alone holds it: a known tag sits only under a parent that lists it', () => {
			const { assertValidXml: assertValidUnderWildcard } = createXmlSchemaAssertions({
				definition: {
					Open: {
						tag: 'Open',
						namespace: NO_NAMESPACE,
						parents: [],
						attributes: { sequence: [], details: {} },
						children: { sequence: [], any: true, details: {} },
						contentModel: {
							kind: 'sequence',
							particles: [{ kind: 'any', notNamespace: [], processContents: 'lax' }],
						},
					},
					Leaf: {
						...leafIn(''),
						tag: 'Leaf',
						parents: [],
						declarations: { '1': { ...leafIn(''), global: true }, '2': leafIn('urn:b') },
					},
				},
				types: {},
				namespaces: { default: NO_NAMESPACE, b: { prefix: 'b', uri: 'urn:b' } },
				schemaName: 'Open',
			})
			const xml = /* xml */ `
				<Open xmlns:b="urn:b">
					<b:Leaf />
				</Open>
			`
			const message = captureErrorMessage(() =>
				assertValidUnderWildcard({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain('[containment] <Leaf> is not a valid child of <Open>')
		})

		it('rejects it in the namespace of a way its parent does not hold', () => {
			const xml = /* xml */ `
				<Plain>
					<Leaf />
				</Plain>
			`
			const message = captureErrorMessage(() =>
				assertValidTwoNamespaces({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain('[namespace] <Leaf> under <Plain>')
		})
	})
})

describe('createXmlSchemaAssertions › assertValidXmlTestCases', () => {
	it('passes when every case is valid', () => {
		const testCases = {
			'passing case': {
				sourceXml: /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />`,
			},
		}
		expect(() => assertValidXmlTestCases({ testCases })).not.toThrow()
	})

	it('a malformed sourceXml → named by its case, in the libxml2 format', () => {
		const testCases = {
			'broken case': { sourceXml: `<Root ${XMLNS_DEFAULT_NAMESPACE}><A></Root>` },
		}
		const message = captureErrorMessage(() => assertValidXmlTestCases({ testCases }))
		expect(message).toMatch(/^broken case › sourceXml: malformed XML - \d+:\d+ \S/)
	})

	it('reports the violations of every invalid case at once, attributed to the case name', () => {
		const testCases = {
			'passing case': {
				sourceXml: /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />`,
			},
			'first invalid case': {
				sourceXml: /* xml */ `
					<Root>
						<A aA="VALID" />
					</Root>
				`,
			},
			'second invalid case': {
				sourceXml: /* xml */ `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />`,
				targetXml: /* xml */ `
					<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
						<A aA="VALID" notASchemaAttribute="x" />
					</Root>
				`,
			},
		}
		const message = captureErrorMessage(() => assertValidXmlTestCases({ testCases }))
		expect(message).toContain('first invalid case › sourceXml')
		expect(message).toContain('second invalid case › targetXml')
		expect(message).toContain("unknown attribute 'notASchemaAttribute'")
		expect(message).not.toContain('passing case')
	})
})

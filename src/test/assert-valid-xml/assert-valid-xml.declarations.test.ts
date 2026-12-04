import { DIALECTE_TEST_NAMESPACES, XMLNS_DEFAULT_NAMESPACE } from '../constant'
import { DEFINITION, TYPES } from '../generated/definition.generated'
import { createXmlSchemaAssertions } from './assert-valid-xml'

import { describe, expect, it } from 'vitest'

import { XMLNS_XSI_NAMESPACE } from '@/helpers/constant'

const { assertValidXml } = createXmlSchemaAssertions({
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
	describe("a parent's own declaration", () => {
		const NO_NAMESPACE = { prefix: '', uri: '' }
		const HOLDER_NAMESPACE = { prefix: 'h', uri: 'urn:h' }
		const empty = {
			attributes: { sequence: [], details: {} },
			children: { sequence: [], details: {} },
		}
		function leaf(required: string) {
			return {
				...empty,
				namespace: NO_NAMESPACE,
				attributes: { sequence: [required], details: { [required]: { required: true as const } } },
			}
		}
		function holds(id: string) {
			return {
				sequence: ['Leaf'],
				details: { Leaf: { declarations: { '': [id] } } },
			}
		}
		const { assertValidXml: assertValidByParent } = createXmlSchemaAssertions({
			definition: {
				// Holder declared in two namespaces: the global one in no namespace holds Leaf 1, which requires x
				Holder: {
					...empty,
					tag: 'Holder',
					namespace: NO_NAMESPACE,
					parents: [],
					children: { sequence: ['Leaf'], details: { Leaf: { declarations: { '': ['1', '2'] } } } },
					declarations: {
						'1': { ...empty, namespace: NO_NAMESPACE, global: true, children: holds('1') },
						'2': { ...empty, namespace: HOLDER_NAMESPACE, global: true, children: holds('2') },
					},
				},
				Leaf: {
					...empty,
					tag: 'Leaf',
					namespace: NO_NAMESPACE,
					parents: ['Holder'],
					declarations: { '1': leaf('x'), '2': leaf('y') },
				},
			},
			types: {},
			namespaces: { default: NO_NAMESPACE, h: HOLDER_NAMESPACE },
			schemaName: 'Holder',
		})

		it('decides what its child requires', () => {
			const message = captureErrorMessage(() =>
				assertValidByParent({ xml: '<Holder><Leaf y="1" /></Holder>', label: 'snippet' }),
			)
			expect(message).toContain("[required] <Leaf> is missing required attribute 'x'")
		})
	})

	describe('xsi:type', () => {
		const NO_NAMESPACE = { prefix: '', uri: '' }
		const empty = {
			attributes: { sequence: [], details: {} },
			children: { sequence: [], details: {} },
		}
		const { assertValidXml: assertValidTyped } = createXmlSchemaAssertions({
			definition: {
				Outer: {
					...empty,
					tag: 'Outer',
					namespace: NO_NAMESPACE,
					parents: [],
					children: { sequence: ['Plain'], details: {} },
				},
				// Plain admits tWide, which adds a required `wide`
				Plain: {
					...empty,
					tag: 'Plain',
					namespace: NO_NAMESPACE,
					parents: ['Outer'],
					variants: ['{urn:t}tWide'],
				},
			},
			types: {
				'{urn:t}tWide': {
					...empty,
					attributes: { sequence: ['wide'], details: { wide: { required: true } } },
				},
			},
			namespaces: { default: NO_NAMESPACE },
			schemaName: 'Plain',
		})
		const XSI = 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"'

		it('accepts the attributes of the type an element names, its prefix bound on an ancestor', () => {
			const xml = /* xml */ `
				<Outer xmlns:t="urn:t" ${XSI}>
					<Plain xsi:type="t:tWide" wide="1" />
				</Outer>
			`
			expect(() => assertValidTyped({ xml, label: 'snippet' })).not.toThrow()
		})

		it('resolves the prefix of the type to the nearest binding, two levels up and rebound below', () => {
			const deeper = /* xml */ `
				<Outer xmlns:t="urn:t" ${XSI}>
					<Plain xmlns:t="urn:other" xsi:type="t:tWide" wide="1" />
				</Outer>
			`
			expect(
				captureErrorMessage(() => assertValidTyped({ xml: deeper, label: 'snippet' })),
			).toContain("[attribute] <Plain> has unknown attribute 'wide'")
			const inherited = /* xml */ `
				<Outer xmlns:t="urn:t" ${XSI}>
					<Plain xsi:type="t:tWide" wide="1" />
				</Outer>
			`
			expect(
				captureErrorMessage(() => assertValidTyped({ xml: inherited, label: 'snippet' })),
			).toBe('')
		})

		it('requires what the type requires', () => {
			const xml = /* xml */ `
				<Outer xmlns:t="urn:t" ${XSI}>
					<Plain xsi:type="t:tWide" />
				</Outer>
			`
			const message = captureErrorMessage(() => assertValidTyped({ xml, label: 'snippet' }))
			expect(message).toContain("[required] <Plain> is missing required attribute 'wide'")
		})

		it('rejects the attributes of a type the element does not name', () => {
			const xml = /* xml */ `
				<Outer>
					<Plain wide="1" />
				</Outer>
			`
			const message = captureErrorMessage(() => assertValidTyped({ xml, label: 'snippet' }))
			expect(message).toContain("[attribute] <Plain> has unknown attribute 'wide'")
		})
	})

	describe('attributes in a namespace', () => {
		const EXT = DIALECTE_TEST_NAMESPACES.ext.uri
		const XMLNS_EXT_NAMESPACE = `xmlns:ext="${EXT}"`

		function violationsOf(xml: string): string {
			return captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
		}

		it('accepts a declared one, under any prefix bound to its namespace', () => {
			expect(
				violationsOf(
					/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT_NAMESPACE} ext:cA="v" />`,
				),
			).toBe('')
			expect(
				violationsOf(/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} xmlns:x="${EXT}" x:cA="v" />`),
			).toBe('')
		})

		it('keeps an attribute of the dialecte namespace apart from a bare one of the same local name', () => {
			const message = violationsOf(
				/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} xmlns:x="${EXT}" x:cA="1" cA="2" />`,
			)
			expect(message).toContain("[attribute] <A> has unknown attribute 'cA'")
			expect(message).not.toContain("'ext:cA'")
		})

		it('requires a required attribute of the dialecte namespace, found under another prefix than its own', () => {
			const xml = /* xml */ `<x:DD_3 xmlns:x="${EXT}" />`
			expect(
				captureErrorMessage(() => assertValidXml({ xml, label: 'snippet', requireComplete: true })),
			).toContain("[required] <DD_3> is missing required attribute 'ext:aDD_3'")
		})

		it('rejects one of a dialecte namespace the element does not declare, by its stored name', () => {
			expect(
				violationsOf(
					/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT_NAMESPACE} ext:unknown="v" />`,
				),
			).toContain("[attribute] <A> has unknown attribute 'ext:unknown'")
			expect(
				violationsOf(/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} xmlns:x="${EXT}" x:unknown="v" />`),
			).toContain("[attribute] <A> has unknown attribute 'ext:unknown'")
		})

		it('rejects one of a foreign namespace, unless a wildcard allows it', () => {
			expect(
				violationsOf(
					/* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_VENDOR_NAMESPACE} vendor:anything="v" />`,
				),
			).toContain("[attribute] <A> has unknown attribute 'vendor:anything'")
		})

		it('accepts what the wildcard allows: ##other takes another namespace, not none', () => {
			const xml = /* xml */ `<AAAA_1 ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_EXT_NAMESPACE} ${XMLNS_VENDOR_NAMESPACE} ext:anything="v" vendor:anything="v" />`
			expect(violationsOf(xml)).toBe('')
			expect(
				violationsOf(/* xml */ `<AAAA_1 ${XMLNS_DEFAULT_NAMESPACE} anything="v" />`),
			).toContain("[attribute] <AAAA_1> has unknown attribute 'anything'")
		})

		it('accepts what the wildcard allows: ##any takes none too', () => {
			const xml = /* xml */ `<DDD_2 ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_VENDOR_NAMESPACE} anything="v" vendor:anything="v" />`
			expect(violationsOf(xml)).toBe('')
		})

		it('accepts xsi attributes and the test record id anywhere', () => {
			const xml = /* xml */ `<A ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_XSI_NAMESPACE} xmlns:dev="${DIALECTE_TEST_NAMESPACES.dev.uri}" xsi:schemaLocation="urn:a a.xsd" dev:id="a1" />`
			expect(violationsOf(xml)).toBe('')
		})
	})
})

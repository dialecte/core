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
	describe('rejects', () => {
		it('schema elements left in no namespace', () => {
			const xml = /* xml */ `
				<Root>
					<A aA="VALID" />
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain('not valid TestDialecte')
			expect(message).toContain('[namespace] <Root>')
			expect(message).toContain('[namespace] <A> under <Root>')
		})

		it('a schema element nested in a foreign-namespace element but left in the wrong namespace', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_VENDOR_NAMESPACE} root="1">
					<A aA="VALID">
						<vendor:Wrapper>
							<AA_3 />
						</vendor:Wrapper>
					</A>
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			// AA_3's schema namespace is the ext namespace; here it inherits the default one.
			expect(message).toContain('[namespace] <AA_3>')
		})

		it('an element reset to no namespace by xmlns="" under a default-namespace parent', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A xmlns="" aA="VALID" />
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain(
				`[namespace] <A> under <Root>: is in (no namespace), schema declares ${DIALECTE_TEST_NAMESPACES.default.uri}`,
			)
		})

		it('an element reset to no namespace is judged by no definition: its namespace reported, its attributes not', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A xmlns="" aA="VALID" zz="1" />
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect({
				namespace: message.includes('[namespace] <A> under <Root>'),
				attribute: message.includes("[attribute] <A> has unknown attribute 'zz'"),
			}).toEqual({ namespace: true, attribute: false })
		})

		it('an element in the default namespace under a parent that has none, told apart from no namespace', () => {
			const xml = /* xml */ `
				<Root root="1">
					<A xmlns="${DIALECTE_TEST_NAMESPACES.default.uri}" aA="VALID" />
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain('[namespace] <Root>: is in (no namespace)')
			expect(message).not.toContain('[namespace] <A>')
		})

		it('a child the schema does not allow under its parent', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A aA="VALID">
						<AAAA_1 aAAAA_1="leaf" />
					</A>
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain('[containment] <AAAA_1> is not a valid child of <A>')
		})

		it('an attribute the schema does not declare', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A aA="VALID" notASchemaAttribute="x" />
				</Root>
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain("[attribute] <A> has unknown attribute 'notASchemaAttribute'")
		})

		it('a missing required attribute, only when requireComplete is on', () => {
			const xml = /* xml */ `
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">
					<A>
						<AA_1 aAA_1="v1" />
					</A>
				</Root>
			`
			// aA is required on <A>; omitted here.
			expect(() => assertValidXml({ xml, label: 'snippet', requireComplete: false })).not.toThrow()
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: true }),
			)
			expect(message).toContain("[required] <A> is missing required attribute 'aA'")
		})

		it('an XML declaration preceded by whitespace, saying how to fix it', () => {
			const xml = /* xml */ `
				<?xml version="1.0" encoding="UTF-8"?>
				<Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />
			`
			const message = captureErrorMessage(() =>
				assertValidXml({ xml, label: 'snippet', requireComplete: false }),
			)
			expect(message).toContain(
				'snippet: malformed XML - the XML declaration must be the very first characters',
			)
		})

		it('an XML declaration preceded by a byte order mark, naming it', function namesByteOrderMark() {
			const xml = `\u{FEFF}<?xml version="1.0" encoding="UTF-8"?><Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />`
			const message = captureErrorMessage(function assertWithByteOrderMark() {
				assertValidXml({ xml, label: 'snippet', requireComplete: false })
			})
			expect(message).toContain('must be the very first characters')
			expect(message).toContain('the byte order mark (U+FEFF) before it')
		})

		it('an XML declaration preceded by a no-break space: not whitespace, the parser says why', function leavesNoBreakSpaceToParser() {
			const xml = `\u{A0}<?xml version="1.0" encoding="UTF-8"?><Root ${XMLNS_DEFAULT_NAMESPACE} root="1" />`
			const message = captureErrorMessage(function assertWithNoBreakSpace() {
				assertValidXml({ xml, label: 'snippet', requireComplete: false })
			})
			expect(message).toContain('snippet: malformed XML')
			expect(message).not.toContain('must be the very first characters')
		})

		const malformedCases: Record<string, string> = {
			'a bare & in a text value': `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1">a & b</Root>`,
			'a bare & in an attribute value': `<Root ${XMLNS_DEFAULT_NAMESPACE} root="a & b" />`,
			'a prefix bound to the empty namespace (xmlns:p="")': `<Root ${XMLNS_DEFAULT_NAMESPACE} xmlns:p="" root="1" />`,
			'a tag closed by another name': `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1"><A aA="x"></Root>`,
			'an attribute given twice': `<Root ${XMLNS_DEFAULT_NAMESPACE} root="1" root="2" />`,
		}

		for (const [description, xml] of Object.entries(malformedCases)) {
			it(`${description} → malformed XML`, () => {
				const message = captureErrorMessage(() =>
					assertValidXml({ xml, label: 'snippet', requireComplete: false }),
				)
				expect(message).toMatch(/^snippet: malformed XML - \d+:\d+ \S/)
			})
		}
	})
})

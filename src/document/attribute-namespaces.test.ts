import { describe, expect } from 'vitest'

import { CUSTOM_RECORD_ID_ATTRIBUTE } from '@/helpers'
import { XMLNS_XSI_NAMESPACE } from '@/helpers/constant'
import {
	DIALECTE_TEST_NAMESPACES,
	XMLNS_DEFAULT_NAMESPACE,
	XMLNS_DEV_NAMESPACE,
	XMLNS_EXT_NAMESPACE,
	runTestCases,
} from '@/test'
import { invariant } from '@/utils'

import type { ActParams, ActResult, BaseXmlTestCase, TestDialecteConfig } from '@/test'

// Every method over the same attributes, end to end: one of the default namespace (`aAAA_2`), one of a namespace the
// dialecte declares (`ext:cAAA_2` - written `x:cAAA_2` by a2's document), one of a namespace it does not (`foo:bar`),
// and one local name in two namespaces (`root`, `ext:root`). a1 and a2 are AAA_2 under two parents, one each, so a
// write that adds one more under aa1 stays within its maxOccurs.
const id = CUSTOM_RECORD_ID_ATTRIBUTE
const sourceXml = /* xml */ `
	<Root ${XMLNS_DEFAULT_NAMESPACE} ${XMLNS_DEV_NAMESPACE} ${XMLNS_EXT_NAMESPACE} ${XMLNS_XSI_NAMESPACE}
		xmlns:foo="urn:foo" xmlns:x="${DIALECTE_TEST_NAMESPACES.ext.uri}" ${id}="root" root="r" ext:root="er">
		<A aA="A">
			<AA_1 ${id}="aa1" aAA_1="aa1">
				<AAA_1 aAAA_1="one"><AAAA_1 aAAAA_1="leaf" /></AAA_1>
				<AAA_2 ${id}="a1" aAAA_2="plain" ext:cAAA_2="qualified" foo:bar="foreign"><AAAA_1 aAAAA_1="leaf" /></AAA_2>
			</AA_1>
			<AA_2 aAA_2="1">
				<AAA_1 aAAA_1="two"><AAAA_1 aAAAA_1="leaf" /></AAA_1>
				<AAA_2 ${id}="a2" aAAA_2="other" x:cAAA_2="other-prefix"><AAAA_1 aAAAA_1="leaf" /></AAA_2>
			</AA_2>
		</A>
	</Root>
`

/** The document as export writes it, serialized. */
async function exported(params: {
	project: ActParams<TestDialecteConfig, TestCase>['project']
	documentId: string
}): Promise<string> {
	const { file } = await params.project.export({ documentId: params.documentId, indent: false })
	return file.text()
}

type TestCase = BaseXmlTestCase & {
	run: (params: ActParams<TestDialecteConfig, TestCase>) => Promise<ActResult | void>
}

describe('attributes of every namespace, end to end', () => {
	const testCases: Record<string, TestCase> = {
		'read: each attribute under the name it is stored by, a foreign one under the document prefix':
			{
				sourceXml,
				run: async ({ source }) => {
					const a1Attributes = await source.query.getAttributes({ tagName: 'AAA_2', id: 'a1' })
					expect(a1Attributes).toEqual({
						aAAA_2: 'plain',
						'ext:cAAA_2': 'qualified',
						'foo:bar': 'foreign',
					})
					const rootAttributes = await source.query.getAttributes({ tagName: 'Root', id: 'root' })
					expect(rootAttributes).toEqual({
						root: 'r',
						'ext:root': 'er',
					})
				},
			},
		"read: a dialecte namespace written with another prefix -> under the dialecte's": {
			sourceXml,
			run: async ({ source }) => {
				const a2Attributes = await source.query.getAttributes({ tagName: 'AAA_2', id: 'a2' })
				expect(a2Attributes).toEqual({
					aAAA_2: 'other',
					'ext:cAAA_2': 'other-prefix',
				})
			},
		},
		'read one: by its stored name, or by local name in its namespace scope': {
			sourceXml,
			run: async ({ source }) => {
				const a1 = { tagName: 'AAA_2', id: 'a1' } as const
				const byStoredName = await source.query.getAttribute(a1, { name: 'ext:cAAA_2' })
				expect(byStoredName).toBe('qualified')
				const byLocalName = await source.query.getAttribute(a1, {
					name: 'cAAA_2',
					namespace: 'ext',
				})
				expect(byLocalName).toBe('qualified')
				const inScope = await source.query.getAttributes(a1, { namespace: 'ext' })
				expect(inScope).toEqual({
					cAAA_2: 'qualified',
				})
			},
		},
		'find: by a namespaced attribute, whatever prefix the document wrote': {
			sourceXml,
			run: async ({ source }) => {
				const found = await source.query.findByAttributes({
					tagName: 'AAA_2',
					attributes: { 'ext:cAAA_2': ['qualified', 'other-prefix'] },
				})
				expect(found.map((record) => record.id).sort()).toEqual(['a1', 'a2'])
			},
		},
		'update: a namespaced attribute by its stored name, the same local name in another namespace untouched':
			{
				sourceXml,
				run: async ({ source }) => {
					await source.transaction(async (tx) => {
						await tx.update(
							{ tagName: 'AAA_2', id: 'a1' },
							{ attributes: { 'ext:cAAA_2': 'changed' } },
						)
						await tx.update({ tagName: 'Root', id: 'root' }, { attributes: { 'ext:root': 'er2' } })
					})
				},
				expectedQueries: [
					'//default:AAA_2[@aAAA_2="plain"][@ext:cAAA_2="changed"]',
					'//default:Root[@root="r"][@ext:root="er2"]',
				],
			},
		'update: clearing a namespaced attribute': {
			sourceXml,
			run: async ({ source }) => {
				await source.transaction(async (tx) => {
					await tx.update(
						{ tagName: 'AAA_2', id: 'a1' },
						{ attributes: { 'ext:cAAA_2': undefined } },
					)
				})
			},
			expectedQueries: ['//default:AAA_2[@aAAA_2="plain"]'],
			unexpectedQueries: ['//default:AAA_2[@aAAA_2="plain"][@ext:cAAA_2]'],
		},
		'update: a foreign attribute by its stored name': {
			sourceXml,
			run: async ({ source, project }) => {
				await source.transaction(async (tx) => {
					await tx.update(
						{ tagName: 'AAA_2', id: 'a1' },
						{ attributes: { 'foo:bar': 'changed' } as {} },
					)
				})
				const xmlString = await exported({ project, documentId: source.documentId })
				expect(xmlString).toContain('foo:bar="changed"')
			},
		},
		'write back what was read: addChild takes the object getAttributes returned': {
			sourceXml,
			run: async ({ source, project }) => {
				const read = await source.query.getAttributes({ tagName: 'AAA_2', id: 'a2' })
				await source.transaction(async (tx) => {
					await tx.addChild(
						{ tagName: 'AA_1', id: 'aa1' },
						{ tagName: 'AAA_2', attributes: { ...read, aAAA_2: 'copy' } },
					)
				})
				const xmlString = await exported({ project, documentId: source.documentId })
				expect(xmlString).toMatch(
					/<AAA_2 [^>]*aAAA_2="copy"[^>]*ext:cAAA_2="other-prefix"|<AAA_2 [^>]*ext:cAAA_2="other-prefix"[^>]*aAAA_2="copy"/,
				)
			},
		},
		'addChild: a foreign attribute by its prefixed name -> refused, no record says what the prefix means':
			{
				sourceXml,
				run: async ({ source }) => {
					const transaction = source.transaction(async (tx) => {
						await tx.addChild(
							{ tagName: 'AA_1', id: 'aa1' },
							{
								tagName: 'AAA_2',
								attributes: { aAAA_2: 'x', 'foo:bar': 'y' } as { aAAA_2: string },
							},
						)
					})
					await expect(transaction).rejects.toThrow(/Unknown namespace prefix 'foo'/)
				},
			},
		'addChild: a foreign attribute by the array form, its namespace given': {
			sourceXml,
			run: async ({ source, project }) => {
				await source.transaction(async (tx) => {
					await tx.addChild(
						{ tagName: 'AA_1', id: 'aa1' },
						{
							tagName: 'AAA_2',
							attributes: [
								{ name: 'aAAA_2', value: 'x' },
								{ name: 'bar', value: 'y', namespace: { prefix: 'foo', uri: 'urn:foo' } },
							],
						},
					)
				})
				const xmlString = await exported({ project, documentId: source.documentId })
				expect(xmlString).toMatch(
					/<AAA_2 [^>]*aAAA_2="x"[^>]*foo:bar="y"|<AAA_2 [^>]*foo:bar="y"[^>]*aAAA_2="x"/,
				)
			},
		},
		'deepClone: every attribute kept, the foreign one with its namespace': {
			sourceXml,
			run: async ({ source, project }) => {
				const tree = await source.query.getTree({ tagName: 'AAA_2', id: 'a1' })
				invariant(tree, {
					key: 'ELEMENT_NOT_FOUND',
					detail: 'a1',
					ref: { tagName: 'AAA_2', id: 'a1' },
				})
				await source.transaction(async (tx) => {
					await tx.deepClone({ tagName: 'AA_1', id: 'aa1' }, tree)
				})
				const xmlString = await exported({ project, documentId: source.documentId })
				expect(xmlString.match(/foo:bar="foreign"/g)?.length).toBe(2)
				expect(xmlString.match(/ext:cAAA_2="qualified"/g)?.length).toBe(2)
				expect(xmlString).toContain('xmlns:foo="urn:foo"')
			},
		},
		"export: the dialecte namespace under the dialecte's prefix, a foreign one under the document's, both declared":
			{
				sourceXml,
				run: async ({ source, project }) => {
					const xmlString = await exported({ project, documentId: source.documentId })
					expect(xmlString).toContain('ext:cAAA_2="other-prefix"')
					expect(xmlString).not.toContain('x:cAAA_2=')
					expect(xmlString).toContain('foo:bar="foreign"')
					expect(xmlString).toContain('xmlns:foo="urn:foo"')
					expect(xmlString).toContain(`xmlns:ext="${DIALECTE_TEST_NAMESPACES.ext.uri}"`)
				},
			},
	}

	async function act(params: ActParams<TestDialecteConfig, TestCase>): Promise<ActResult | void> {
		return params.testCase.run(params)
	}

	runTestCases.withExport({ testCases, act })
})

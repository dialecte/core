import { EXT_URI } from './order-children.fixtures.constants'

import type { Node } from './order-children.fixtures.types'
import type { AnyDefinition, ElementDefinition, Particle } from '@/types'

/** Nodes as refs hold them: a tag and an id. */
export function nodes(...specs: [string, string][]): Node[] {
	return specs.map(([tagName, id]) => ({ tagName, id }))
}

/** Nodes as records hold them: a tag, an id and a namespace URI. */
export function held(...specs: [string, string, string][]): Node[] {
	return specs.map(([tagName, id, uri]) => ({ tagName, id, namespace: { uri } }))
}

/** A definition entry holding only what ordering reads: its namespace, its sequence and its content model (a wildcard in it, one sequence occurring once, as the generator writes). */
export function element(params: {
	tag: string
	uri: string
	sequence?: string[]
	particles?: Particle[]
}): ElementDefinition {
	const { tag, uri, sequence = [], particles } = params
	return {
		tag,
		namespace: { prefix: uri === EXT_URI ? 'ext' : '', uri },
		parents: [],
		attributes: { sequence: [], details: {} },
		children: { sequence, details: {}, ...(particles && { any: true as const }) },
		...(particles && { contentModel: { kind: 'sequence', minOccurs: 1, maxOccurs: 1, particles } }),
	}
}

export function definitionOf(...elements: ElementDefinition[]): AnyDefinition {
	return Object.fromEntries(elements.map((entry) => [entry.tag, entry]))
}

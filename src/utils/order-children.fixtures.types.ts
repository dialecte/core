/** A node as ordering reads it: a tag and an id, and the namespace URI of a node a record holds. */
export type Node = { tagName: string; id: string; namespace?: { uri: string } }

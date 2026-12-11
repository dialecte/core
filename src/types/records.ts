import type {
	AnyDialecteConfig,
	ElementsOf,
	AttributesOf,
	ParentsOf,
	ChildrenOf,
} from './dialecte-config'
import type { OperationStatus } from './operations'

export type Namespace = {
	prefix: string
	uri: string
}

/**
 * A ref: a pointer to a record by id and tag. It carries no namespace, so it is no element kind: a vendor homonym
 * and the dialecte's element share a ref's shape. Compare kinds on records (`sameElementKind`).
 */
export type AnyRelationship = {
	id: string
	tagName: string
}

export type ParentRelationship<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = Omit<AnyRelationship, 'tagName'> & {
	tagName: ParentsOf<GenericConfig, GenericElement>
}

export type ChildRelationship<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = Omit<AnyRelationship, 'tagName'> & {
	tagName: ChildrenOf<GenericConfig, GenericElement>
}

export type AnyAttribute = {
	name: string
	value: string
	namespace?: Namespace
}

export type Attribute<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = Omit<AnyAttribute, 'name' | 'namespace'> & {
	name: AttributesOf<GenericConfig, GenericElement>
}

export type AnyQualifiedAttribute = Omit<AnyAttribute, 'namespace'> & {
	namespace: Namespace
}

export type QualifiedAttribute<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = Omit<Attribute<GenericConfig, GenericElement>, 'namespace'> & {
	namespace: Namespace
}

//== Raw Record

export type RawRecord<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = {
	id: string
	tagName: GenericElement
	namespace: Namespace
	attributes: Array<
		Attribute<GenericConfig, GenericElement> | QualifiedAttribute<GenericConfig, GenericElement>
	>
	value: string
	parent: ParentRelationship<GenericConfig, GenericElement> | null
	children: ChildRelationship<GenericConfig, GenericElement>[]
}

export type AnyRawRecord = {
	id: string
	tagName: string
	namespace: Namespace
	attributes: AnyAttribute[]
	value: string
	parent: AnyRelationship | null
	children: AnyRelationship[]
}

//== Tracked Record

export type TrackedRecord<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = RawRecord<GenericConfig, GenericElement> & {
	status: OperationStatus
}

export type AnyTrackedRecord<GenericConfig extends AnyDialecteConfig = AnyDialecteConfig> =
	TrackedRecord<GenericConfig, ElementsOf<GenericConfig>>

//== Tree Record

export type TreeRecord<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> = TrackedRecord<GenericConfig, GenericElement> & {
	tree: TreeRecord<GenericConfig, ChildrenOf<GenericConfig, GenericElement>>[]
}

export type AnyTreeRecord<GenericConfig extends AnyDialecteConfig = AnyDialecteConfig> = TreeRecord<
	GenericConfig,
	ElementsOf<GenericConfig>
>

export type DialecteRecord<
	GenericConfig extends AnyDialecteConfig,
	GenericElement extends ElementsOf<GenericConfig>,
> =
	| RawRecord<GenericConfig, GenericElement>
	| TrackedRecord<GenericConfig, GenericElement>
	| TreeRecord<GenericConfig, GenericElement>

export type AnyDialecteRecord = AnyRawRecord | AnyTrackedRecord | AnyTreeRecord

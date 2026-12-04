import type {
	AdmittingConfig,
	AdmittingDefinition,
	AdmittingParent,
} from './is-child-admitted.types'

/** One `isChildAdmitted` case: a child (tag, namespace) under a parent, read with a config. */
export type AdmissionRow = {
	dialecteConfig: AdmittingConfig
	definition: AdmittingDefinition
	parent: AdmittingParent
	tagName: string
	namespaceUri: string
	expected: boolean
}

/** One `isChildAdmittedByName` case: a child known by its tag only. */
export type NamedAdmissionRow = Omit<AdmissionRow, 'namespaceUri'>

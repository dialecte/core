/** A registry group once bound: each function a leaf called without its first argument, each nested group bound alike. */
export type BoundModuleGroup = {
	[key: string]: ((...args: unknown[]) => unknown) | BoundModuleGroup
}

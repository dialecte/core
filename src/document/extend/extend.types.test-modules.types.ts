import type { BASE_MODULES, LOCAL_MODULES } from './extend.types.test-modules.constants'
import type { ExtendedDocument, ExtendedQuery, ExtendedTransaction } from '@/document'
import type { TestDialecteConfig } from '@/test'

/** The test dialecte's configuration, the one every fixture of the type tests types against. */
export type Config = TestDialecteConfig

/** What the stand-in for a dialecte's group answers for one element. */
export type ElementInfo<GenericTag extends string = string> = { tagName: GenericTag; title: string }

/** The stand-in modules of a dialecte, as a type. */
export type BaseModules = typeof BASE_MODULES

/** The local modules of an app, as a type. */
export type LocalModules = typeof LOCAL_MODULES

/** The query a local verb receives: core, the base group and every local module. */
export type LocalQuery = ExtendedQuery<Config, BaseModules & LocalModules>

/** The transaction a local transaction verb receives. */
export type LocalTransaction = ExtendedTransaction<Config, BaseModules & LocalModules>

/** The document of the base modules and the local modules. */
export type LocalDocument = ExtendedDocument<Config, BaseModules & LocalModules>

/** The document an app is handed: the base modules only. */
export type HandedDocument = ExtendedDocument<Config, BaseModules>

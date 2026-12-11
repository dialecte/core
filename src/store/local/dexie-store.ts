import { applyRecordPatch } from '../apply-record-patch'
import { tellCommitProgress } from '../commit-progress'
import { applyDocumentUpdates, assertDocumentPlace } from '../document-path'
import { ignoreDestroyOutcome } from '../ignore-destroy-outcome'
import { checkCallId, toJsonCopy } from '../json-values'
import { isOwnImporting } from '../own-import'
import { refuseUnnamableProject } from '../project-name'
import { createRunningOperations } from '../running-operations'
import {
	throwDocumentAlreadyRegistered,
	throwDocumentNotRegistered,
	throwDuplicateRecordIds,
	throwOpenElsewhere,
	throwRecordToUpdateNotFound,
	throwStoreClosed,
} from '../store-errors'
import {
	TABLE_DOCUMENTS,
	TABLE_CHANGELOG,
	TABLE_META,
	TABLE_BLOBS,
	recordTableName,
	blobTableName,
	DOCUMENTS_SCHEMA,
	CHANGELOG_SCHEMA,
	META_SCHEMA,
	BLOBS_SCHEMA,
	BLOB_DATA_SCHEMA,
} from '../store.constants'
import { toStoredRecords } from '../stored-record'
import { removeUnfinishedImports } from '../unfinished-imports'
import { writeOutcomeOf } from '../write-outcome'
import {
	DESTROY_LOCK_ASK_INTERVAL_MS,
	DESTROY_LOCK_WAIT_MS,
	DISCARDED_SEQUENCE,
	IMPORT_LOCK_PREFIX,
	CLOSING_LOCAL_CONNECTIONS,
	DEFAULT_RECORD_SCHEMA,
	LOCAL_DESTROY_TURNS,
	OPEN_LOCAL_CONNECTIONS,
	OPEN_LOCK_PREFIX,
	VERSION_KEY_PREFIX,
	ENGINE_META_KEY,
} from './dexie-store.constants'

import Dexie from 'dexie'

import { describeChangeLogStep } from '@/document/transaction/commit/describe-commit-changes'
import { throwDialecteError, toDialecteError } from '@/errors'
import { NOOP_PERF } from '@/perf'
import { runExport } from '@/project/io/run-export'
import { runImport } from '@/project/io/run-import'
import { requireStoreRuntime } from '@/project/io/store-runtime'
import { tellSessionWritten } from '@/store/import-progress/import-progress'

import type {
	Store,
	ChangeLogEntry,
	ChangeLogMeta,
	CommitAnswer,
	ExportFileParams,
	ExportFileResult,
	ExportSource,
	ImportFileParams,
	ImportFileResult,
	ImportTarget,
	WriteSessionControl,
	RecordSchema,
	StoreVersion,
	WriteOutcome,
} from '../store.types'
import type { DistributiveOmit, HistoryStep } from '../store.types'
import type {
	DexieStoreOptions,
	EngineMetaRow,
	SteppedHistory,
	StoredDocumentRow,
	StoreTransactionParams,
} from './types'
import type { Perf } from '@/perf'
import type { ChangedRecord, DocumentRecord, DocumentUpdates } from '@/project'
import type { StoreRuntime } from '@/project/io/store-runtime.types'
import type { AnyRawRecord, BlobAttachment, BlobRecord, RecordPatch } from '@/types'
import type { Table, Transaction } from 'dexie'

/** The `_meta` row of a document's version: how many writes it has taken. */
function versionKey(documentId: string): string {
	return `${VERSION_KEY_PREFIX}${documentId}`
}

/**
 * The database's engine id, inside a read-write transaction holding `_meta`: its row read, drawn when there is none
 * (128 random bits, never from `crypto.randomUUID`: an id spends nothing a seeded id sequence counts on). The one
 * place the row is drawn.
 */
// dialecte-allow argument-mutation: the database's own `_meta`, written in the caller's read-write transaction
async function engineIdIn(params: { meta: Table }): Promise<string> {
	const { meta } = params
	const held: EngineMetaRow | undefined = await meta.get(ENGINE_META_KEY)
	if (held) return held.engineId
	const bytes = crypto.getRandomValues(new Uint8Array(16))
	const engineId = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
	await meta.add({ key: ENGINE_META_KEY, engineId })
	return engineId
}

function importLockName(params: { storeName: string; writeId: string }): string {
	return `${IMPORT_LOCK_PREFIX}${params.storeName}:${params.writeId}`
}

/** `run` once every destroy of the name called before it in this realm has settled. */
function inDestroyTurn(params: { name: string; run: () => Promise<void> }): Promise<void> {
	const { name, run } = params
	const turn = (LOCAL_DESTROY_TURNS.get(name) ?? Promise.resolve()).then(run)
	const settled = turn.catch(ignoreDestroyOutcome)
	LOCAL_DESTROY_TURNS.set(name, settled)
	void settled.then(function forgetTurn() {
		if (LOCAL_DESTROY_TURNS.get(name) === settled) LOCAL_DESTROY_TURNS.delete(name)
	})
	return turn
}

/** A hold of the open lock let go, once granted. */
function letHoldGo(release: () => void): void {
	release()
}

/**
 * Whether an import still runs in some connection of this origin: its lock is held. The lock is
 * asked for, not listed, so an import that takes it after the registry was read is not missed; one
 * without a `writeId` (stored before imports carried one), or where Web Locks are missing, runs nowhere.
 */
async function isImportRunning(params: {
	storeName: string
	document: DocumentRecord
}): Promise<boolean> {
	const { storeName, document } = params
	if (!navigator.locks || document.writeId === undefined) return false
	const name = importLockName({ storeName, writeId: document.writeId })
	return navigator.locks.request(name, { ifAvailable: true }, (lock) => lock === null)
}

/**
 * Translate a backend-agnostic RecordSchema into Dexie's schema DSL string.
 *
 * Dexie format: '++primaryKey, field1, field2, [compound1+compound2], *arrayField'
 */
export function buildDexieSchema(schema: RecordSchema): string {
	const pk = schema.autoIncrement ? `++${schema.primaryKey}` : schema.primaryKey
	const parts: string[] = [pk]

	for (const idx of schema.indexes) {
		parts.push(idx)
	}
	for (const compound of schema.compoundIndexes) {
		parts.push(`[${compound.join('+')}]`)
	}
	for (const arr of schema.arrayIndexes) {
		parts.push(`*${arr}`)
	}

	return parts.join(', ')
}

/**
 * DexieStore — IndexedDB-backed Store implementation via Dexie.
 *
 * Manages partitioned tables: one `xel_{documentId}` per registered file.
 * Dynamic schema versioning via close/reopen with version bump.
 *
 * Constructor takes the project name and optionally a RecordSchema from the dialecte config.
 */
export class DexieStore implements Store {
	readonly name: string
	private db: Dexie
	private schemaVersion = 1
	private readonly dexieRecordSchema: string
	/** Dev-only perf helper from the owning Project (no-op unless dev.perf is on). */
	private readonly perf: Perf
	/** The dialecte `importFile` imports with; its imports run in this realm, through `runImport`. */
	private readonly runtime?: StoreRuntime
	/** In-memory file registry - avoids bootstrap connections during close/reopen */
	private knownDocuments: Map<string, DocumentRecord> = new Map()
	/** Serialization lock for schema-changing operations */
	private schemaLock: Promise<void> = Promise.resolve()
	/**
	 * Set when the connection does not hold the shared schema as it is: before the first open (the connection is not
	 * made yet), after the store closed its own connection, or when another connection/realm upgraded the schema (an
	 * import elsewhere added an xel_<id> table) and IndexedDB closed ours via `versionchange`. The next data access
	 * self-heals through ensureCurrentSchema.
	 */
	private stale = true
	/**
	 * Record count per document, as `count` last read it, with the document's version count it was read at: answered
	 * again only while the document is at that version (IndexedDB counts by iterating: about 50 ms for 90,000 records).
	 */
	private readonly recordCounts = new Map<string, { count: number; at: number }>()
	/** Set by `close()`, cleared by `open()`: a closed store refuses every operation started after it. */
	private closed = false
	/** How many times `close()` was called: an `open()` refuses when one came after it was called. */
	private closings = 0
	/** The operations running: `close()` closes the connection, `open()` and `destroy()` go on, once none is left. */
	private readonly operations = createRunningOperations()
	/**
	 * This connection's shared hold of the open lock, from its ask until let go: its release once
	 * granted (none while this connection holds none).
	 */
	private openHold: Promise<() => void> | undefined
	/** `openHold` once granted (the same promise): an operation then runs on at once, without a turn of waiting. */
	private grantedHold: Promise<() => void> | undefined
	/** This store's own destroy while it runs: an operation started meanwhile goes on once it has ended. */
	private destroying: Promise<void> | undefined
	/** Settles once this connection's last hold of the open lock is let go for good. */
	private openHoldEnded: Promise<unknown> = Promise.resolve()

	constructor(projectName: string, options?: DexieStoreOptions) {
		refuseUnnamableProject({ project: projectName })
		this.name = projectName
		this.dexieRecordSchema = buildDexieSchema(options?.recordSchema ?? DEFAULT_RECORD_SCHEMA)
		this.perf = options?.perf ?? NOOP_PERF
		this.runtime = options?.runtime
		this.db = new Dexie(projectName)
	}

	// --- Lifecycle ---

	/**
	 * Open: an import found unfinished is removed - unless a connection still runs it (its Web Lock
	 * is held). Where Web Locks are missing, every unfinished import is removed.
	 */
	async open(): Promise<void> {
		const closingsAtCall = this.closings
		// an operation still running keeps its connection: the store opens once it is done, and once its
		// own destroy has ended
		await this.operations.whenIdle()
		while (this.destroying) await this.destroying.catch(ignoreDestroyOutcome)
		// a close() called after this open() wins: the store stays closed
		if (this.closings !== closingsAtCall) throwStoreClosed({ storeName: this.name })
		this.closed = false
		await this.holdOpen()
		// counted as an operation: a close() meanwhile closes the connection this reopens
		await this.tracked(async () => {
			// under the schema lock: a write waits for the connection this reload makes, never takes the one it closes; a
			// connection open and current (a second open at once) is kept, never closed under what runs on it
			await this.withSchemaLock(async () => {
				if (!this.db.isOpen() || this.stale) await this.reloadFromPersisted()
			})
			await removeUnfinishedImports({
				store: this.ownSweepTarget(),
				isRunning: (document) => isImportRunning({ storeName: this.name, document }),
			})
		})
	}

	/**
	 * Refuse every operation started from now on until opened again; the connection itself closes once
	 * the operations running complete, and the close is settled once its hold on the open lock is let
	 * go (a destroy of another tab is not refused for it). The database stays.
	 */
	async close(): Promise<void> {
		this.closed = true
		this.closings += 1
		if (this.operations.count === 0) {
			const holdEnded = this.openHoldEnded
			this.letOpenHoldGo()
			this.closeConnection()
			await holdEnded
			return
		}
		await this.holdUntilIdle()
	}

	/**
	 * Closed with operations running: its hold of the open lock is let go once they end - a destroy of
	 * another tab is refused until then, as a SQLite store of another tab counts - and a destroy of the
	 * name in this realm lets them complete first.
	 */
	private async holdUntilIdle(): Promise<void> {
		const hold = this.openHold
		const holdEnded = this.openHoldEnded
		// an open() after this close() takes a hold of its own
		this.openHold = undefined
		const until = this.operations.whenIdle().then(function letGoOnceIdle() {
			void hold?.then(letHoldGo)
			return holdEnded
		})
		CLOSING_LOCAL_CONNECTIONS.markClosing({ name: this.name, until })
		await until
	}

	/**
	 * Delete the database, once the operations running complete; refused `PROJECT_OPEN_ELSEWHERE` while
	 * another connection - of this tab or another - is open, nothing removed.
	 */
	async destroy(): Promise<void> {
		// one destroy of this store at a time: another one called meanwhile starts once it has ended
		while (this.destroying) await this.destroying.catch(ignoreDestroyOutcome)
		const destroying = this.destroyOnceIdle()
		this.destroying = destroying
		try {
			await destroying
		} finally {
			if (this.destroying === destroying) this.destroying = undefined
		}
	}

	private async destroyOnceIdle(): Promise<void> {
		// an operation still running completes before the database goes
		await this.operations.whenIdle()
		// one destroy of the name at a time in this realm: none finds another's hold let go meanwhile
		await inDestroyTurn({ name: this.name, run: this.destroyIfAlone.bind(this) })
	}

	private async destroyIfAlone(): Promise<void> {
		const closingsAtCall = this.closings
		// a store never opened, or closed, holds none: refused, it takes none
		const wasOpen = this.openHold !== undefined
		this.letOpenHoldGo()
		// its own hold let go for good first, and the holds of the connections of the realm closed with
		// operations running: the lock is then free unless another connection holds it
		await this.openHoldEnded
		await CLOSING_LOCAL_CONNECTIONS.settled({ name: this.name })
		const destroyed = navigator.locks
			? await this.deleteWhenAlone()
			: await this.deleteWhenAloneInRealm()
		if (destroyed) return
		// refused: this connection stays as it was, unless closed meanwhile
		if (wasOpen && this.closings === closingsAtCall) await this.holdOpen()
		throwOpenElsewhere({ storeName: this.name })
	}

	/**
	 * The database deleted under the open lock had alone - waited for a moment, as a connection closed
	 * just before lets it go asynchronously; `false` when another connection still holds it.
	 */
	private async deleteWhenAlone(): Promise<boolean> {
		const deadline = performance.now() + DESTROY_LOCK_WAIT_MS
		for (;;) {
			const destroyed = await navigator.locks.request(
				`${OPEN_LOCK_PREFIX}${this.name}`,
				{ mode: 'exclusive', ifAvailable: true },
				this.deleteIfAlone.bind(this),
			)
			if (destroyed) return true
			if (performance.now() >= deadline) return false
			await new Promise(function waitAMoment(resolve) {
				setTimeout(resolve, DESTROY_LOCK_ASK_INTERVAL_MS)
			})
		}
	}

	/** The database deleted when the open lock is had alone; nothing done when another connection holds it. */
	private async deleteIfAlone(lock: Lock | null): Promise<boolean> {
		if (lock === null) return false
		return this.deleteDatabase()
	}

	/** With no Web Locks: the database deleted when no other connection of the realm is open, as above. */
	private async deleteWhenAloneInRealm(): Promise<boolean> {
		if (OPEN_LOCAL_CONNECTIONS.others({ name: this.name, connection: this }) > 0) return false
		return this.deleteDatabase()
	}

	/** The database deleted, its connection closed first; what this connection knew of it forgotten. */
	private async deleteDatabase(): Promise<true> {
		if (this.db.isOpen()) {
			this.db.close()
			await tick()
		}
		await Dexie.delete(this.name)
		this.knownDocuments.clear()
		this.recordCounts.clear()
		// its next operation builds the connection again, under the schema lock, on a new database: the store
		// reads empty, as every store does
		this.stale = true
		return true
	}

	/**
	 * This connection counted open: the open lock held shared (seen by every tab), or, with no Web Locks,
	 * counted in the realm. Waits while a destroy holds the lock alone; an open at once shares the hold.
	 */
	private async holdOpen(): Promise<void> {
		if (this.openHold === undefined) {
			const asked = this.askOpenHold()
			this.openHold = asked
			void asked.then(this.markGranted.bind(this, asked))
		}
		await this.openHold
	}

	/** The hold granted, unless let go or asked again since. */
	private markGranted(asked: Promise<() => void>): void {
		if (this.openHold === asked) this.grantedHold = asked
	}

	/** Whether this connection's open hold is granted now: an operation needs no wait for it. */
	private holdsOpen(): boolean {
		return this.openHold !== undefined && this.grantedHold === this.openHold
	}

	/** The open lock asked for shared, its release once granted; with no Web Locks, counted in the realm. */
	private askOpenHold(): Promise<() => void> {
		const name = this.name
		if (!navigator.locks) {
			OPEN_LOCAL_CONNECTIONS.markOpen({ name, connection: this })
			return Promise.resolve(this.countClosed.bind(this))
		}
		let ended: Promise<unknown> = Promise.resolve()
		const granted = new Promise<() => void>(function requestHold(grant) {
			ended = navigator.locks.request(
				`${OPEN_LOCK_PREFIX}${name}`,
				{ mode: 'shared' },
				function holdShared() {
					return new Promise<void>(function holdUntilLetGo(letGo) {
						grant(letGo)
					})
				},
			)
		})
		this.openHoldEnded = ended
		return granted
	}

	/** This connection counted open in the realm no more (where there are no Web Locks). */
	private countClosed(): void {
		OPEN_LOCAL_CONNECTIONS.markClosed({ name: this.name, connection: this })
	}

	/** The hold let go: at once when granted, else once it is (a close while the open waits for it). */
	private letOpenHoldGo(): void {
		const hold = this.openHold
		this.openHold = undefined
		void hold?.then(letHoldGo)
	}

	// --- Cross-realm reconciliation ---

	/**
	 * Bring this connection in sync with the shared persisted state (document
	 * registry + schema). Used by the owning Project when a cross-realm import /
	 * removal broadcast arrives, so a subsequent read sees the new partition.
	 */
	async reconcile(): Promise<void> {
		return this.operation(() => this.currentConnection())
	}

	/**
	 * Read-only probe: can this connection serve the document's records right now?
	 * True only when the document is registered here and its backing table exists
	 * in the current schema. Does not mutate - call reconcile() first to self-heal (the Store contract's probe, read by
	 * the Project's document status). Answered once no reload of the connection runs (an open making it again is
	 * waited for); it never starts one itself, so before a store's first open, or before an open after a close queues
	 * its reload, it answers false.
	 */
	async isDocumentReadable(documentId: string): Promise<boolean> {
		return this.operation(async () => {
			// once no reload runs (an open making the connection again is waited for); a probe: it starts none itself
			await this.schemaLock.catch(ignoreSchemaFailure)
			if (!this.knownDocuments.has(documentId)) return false
			const tableName = this.resolveTableName(documentId)
			return this.db.isOpen() && this.db.tables.some((table) => table.name === tableName)
		})
	}

	// --- File registry ---

	async registerDocument(file: DocumentRecord): Promise<void> {
		return this.operation(() => this.registerDocumentUnguarded(file))
	}

	async getDocument(documentId: string): Promise<DocumentRecord | undefined> {
		return this.operation(() => this.getDocumentUnguarded(documentId))
	}

	async getDocuments(): Promise<DocumentRecord[]> {
		return this.operation(() => this.getDocumentsUnguarded())
	}

	async updateDocument(documentId: string, updates: DocumentUpdates): Promise<void> {
		return this.operation(() => this.updateDocumentUnguarded(documentId, updates))
	}

	async removeDocument(documentId: string): Promise<void> {
		return this.operation(() => this.removeDocumentUnguarded(documentId))
	}

	// --- Record access ---

	async get(id: string, documentId: string): Promise<AnyRawRecord | undefined> {
		return this.operation(() => {
			const recordName = this.resolveTableName(documentId)
			return this.read({
				documentId,
				tables: [],
				onUnregistered: noRecord,
				run: function getInTransaction(tx) {
					return tx.table<AnyRawRecord>(recordName).get(id)
				},
			})
		})
	}

	async getByDocumentId(documentId: string): Promise<AnyRawRecord[]> {
		return this.operation(() => {
			const recordName = this.resolveTableName(documentId)
			return this.read({
				documentId,
				tables: [],
				onUnregistered: noRecords,
				run: function listInTransaction(tx) {
					return tx.table<AnyRawRecord>(recordName).toArray()
				},
			})
		})
	}

	/** The document's version now, read without a record: its `writes:<id>` row and the engine row of `_meta`. */
	async readVersion(params: { documentId: string }): Promise<StoreVersion> {
		return this.operation(() => this.readVersionUnguarded(params))
	}

	async count(documentId: string): Promise<number> {
		return this.operation(() => this.countUnguarded(documentId))
	}

	async getByTagNameInDocument(tagName: string, documentId: string): Promise<AnyRawRecord[]> {
		return this.operation(() => this.getByTagNameInDocumentUnguarded(tagName, documentId))
	}

	async getMany(ids: string[], documentId: string): Promise<(AnyRawRecord | undefined)[]> {
		return this.operation(() => this.getManyUnguarded(ids, documentId))
	}

	// --- Import ---

	/** Runs in this realm, holding a Web Lock for the import so another connection's `open` keeps it. */
	async importFile(params: ImportFileParams): Promise<ImportFileResult> {
		return this.operation(async () => {
			const { file, options, writeId = crypto.randomUUID(), onProgress, signal } = params
			const runtime = requireStoreRuntime({
				runtime: this.runtime,
				storeName: this.name,
				operation: 'import',
			})
			const target = this.ownImportTarget()
			function run(): Promise<ImportFileResult> {
				return runImport({ store: target, runtime, file, options, writeId }, { onProgress, signal })
			}
			if (!navigator.locks) return run()
			return navigator.locks.request(importLockName({ storeName: this.name, writeId }), run)
		})
	}

	// --- Export ---

	async exportFile(params: ExportFileParams): Promise<ExportFileResult> {
		return this.operation(async () => {
			const { documentId, options, onProgress, signal } = params
			const runtime = requireStoreRuntime({
				runtime: this.runtime,
				storeName: this.name,
				operation: 'export',
			})
			return runExport(
				{ source: this.ownExportSource(), runtime, documentId, options },
				{ onProgress, signal },
			)
		})
	}

	/** The registry first, then the changelog: no index carries the id there, so it is scanned (a rare call). */
	async getWriteOutcome(params: { writeId: string }): Promise<WriteOutcome> {
		return this.operation(async () => {
			const { writeId } = params
			const documents = await this.getDocumentsUnguarded()
			const committed = await this.read({
				tables: [TABLE_CHANGELOG],
				run: function committedInTransaction(tx) {
					return tx
						.table<ChangeLogEntry>(TABLE_CHANGELOG)
						.filter(function ofTheWrite(entry) {
							return entry.writeId === writeId
						})
						.first()
				},
			})
			return writeOutcomeOf({ documents, writeId, committed: committed !== undefined })
		})
	}

	// --- Writes ---

	async bulkWrite(
		documentId: string,
		ops: { creates?: AnyRawRecord[]; updates?: RecordPatch[]; deletes?: string[] },
	): Promise<void> {
		return this.operation(() => this.bulkWriteUnguarded(documentId, ops))
	}

	async commit(params: {
		documentId: string
		writeId: string
		creates: AnyRawRecord[]
		updates: AnyRawRecord[]
		deletes: ReadonlyArray<ChangedRecord>
		onProgress: (current: number, total: number) => void
	}): Promise<CommitAnswer> {
		return this.operation(async () => {
			try {
				const { documentId, writeId, creates, updates, deletes: deleteRefs, onProgress } = params
				// deleted by id: a ref's tag and parent only tell the change
				const deletes = deleteRefs.map((ref) => ref.id)
				// a document not registered refused first, in the order every store refuses: a check of the schema only, the
				// write's tables are taken in its transaction
				await this.writeTable(documentId)
				const recordName = this.resolveTableName(documentId)

				try {
					const version = await this.inTransaction({
						documentId,
						tables: [TABLE_DOCUMENTS, TABLE_CHANGELOG, TABLE_META],
						run: async function commitInTransaction(tx) {
							// still importing: refused as not registered, then a writeId that is not well-formed text
							const document = await tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).get(documentId)
							if (document && withStatus(document).status === 'importing') {
								throwDocumentNotRegistered({ documentId, what: 'a commit' })
							}
							checkCallId({ field: 'writeId', value: writeId })
							const table = tx.table<AnyRawRecord>(recordName)
							const changelog = tx.table<ChangeLogEntry, number, Omit<ChangeLogEntry, 'id'>>(
								TABLE_CHANGELOG,
							)
							const meta = tx.table<ChangeLogMeta>(TABLE_META)
							// Snapshot before-state for undo; an update of a record the document does not
							// hold aborts the commit before anything is written
							const beforeSnapshots = await snapshotBefore({ table, updates, documentId })

							// every refusal before anything is written: a create that is not JSON, a taken id,
							// then an update that is not JSON
							const created = toStoredRecords({ records: creates })
							if (created.length > 0) await addRecords({ table, creates: created, documentId })
							const updated = toStoredRecords({ records: updates })

							if (updated.length > 0) {
								try {
									await table.bulkPut(updated)
								} catch (error) {
									throwDialecteError('STORE_BULK_UPDATE_FAILED', {
										detail: error instanceof Error ? error.message : String(error),
										cause: error instanceof Error ? error : undefined,
									})
								}
							}

							// the deleted records as they are at this step: one the commit created or updated is kept so
							const deletedSnapshots = deletes.length > 0 ? await table.bulkGet(deletes) : []
							if (deletes.length > 0) {
								try {
									await table.bulkDelete(deletes)
								} catch (error) {
									throwDialecteError('STORE_DELETE_FAILED', {
										detail: error instanceof Error ? error.message : String(error),
										cause: error instanceof Error ? error : undefined,
									})
								}
							}

							// the undone entries discarded: no sequence, no operations, their ids kept for the outcome
							const head = await getHead({ meta, documentId })
							await changelog
								.where({ documentId })
								.filter((e) => e.sequenceNumber > head)
								// dialecte-allow argument-mutation: Dexie's modify hands each stored entry to change in place
								.modify(function discard(discarded) {
									discarded.sequenceNumber = DISCARDED_SEQUENCE
									discarded.operations = { creates: [], updates: [], deletes: [] }
								})

							const newSeq = head + 1
							const entry: Omit<ChangeLogEntry, 'id'> = {
								documentId,
								sequenceNumber: newSeq,
								timestamp: Date.now(),
								writeId,
								operations: {
									creates: created,
									updates: updated.map((after, i) => ({ before: beforeSnapshots[i], after })),
									deletes: deletedSnapshots.filter(Boolean) as AnyRawRecord[],
								},
							}
							await changelog.add(entry)
							await setHead({ meta, documentId, value: newSeq })
							return bumpVersion({ meta, documentId })
						},
					})
					tellCommitProgress({
						onProgress,
						parts: [creates.length, updates.length, deletes.length],
					})
					return { version }
				} catch (error) {
					if (toDialecteError(error)) throw error
					throwDialecteError('STORE_COMMIT_FAILED', {
						detail: error instanceof Error ? error.message : String(error),
						cause: error instanceof Error ? error : undefined,
					})
				}
			} finally {
				this.recordCounts.delete(params.documentId)
			}
		})
	}

	// --- History ---

	async undo(params: { documentId: string; changeId: string }): Promise<HistoryStep | false> {
		const { documentId, changeId } = params
		return this.operation(async () => {
			checkCallId({ field: 'changeId', value: changeId })
			try {
				const stepped = await this.stepHistory({ documentId, direction: 'back' })
				if (!stepped) return false
				return {
					changeId,
					changes: describeChangeLogStep({ operations: stepped.operations, direction: 'back' }),
					version: stepped.version,
				}
			} finally {
				this.recordCounts.delete(documentId)
			}
		})
	}

	async redo(params: { documentId: string; changeId: string }): Promise<HistoryStep | false> {
		const { documentId, changeId } = params
		return this.operation(async () => {
			checkCallId({ field: 'changeId', value: changeId })
			try {
				const stepped = await this.stepHistory({ documentId, direction: 'forward' })
				if (!stepped) return false
				return {
					changeId,
					changes: describeChangeLogStep({ operations: stepped.operations, direction: 'forward' }),
					version: stepped.version,
				}
			} finally {
				this.recordCounts.delete(documentId)
			}
		})
	}

	/**
	 * One step of the document's history, back or forward, in one transaction: the head read, its entry looked up, the
	 * records written back, the head moved - so two steps at once never take the same entry. Answers what it applied
	 * and the version it produced, or nothing at that end of the history (or for a document not registered).
	 */
	private async stepHistory(params: {
		documentId: string
		direction: 'back' | 'forward'
	}): Promise<SteppedHistory | undefined> {
		const { documentId, direction } = params
		const recordName = this.resolveTableName(documentId)
		return this.inTransaction({
			documentId,
			tables: [TABLE_CHANGELOG, TABLE_META],
			onUnregistered: function nothingToStep() {
				return undefined
			},
			run: async function stepInTransaction(tx) {
				const table = tx.table<AnyRawRecord>(recordName)
				const meta = tx.table<ChangeLogMeta>(TABLE_META)
				const head = await getHead({ meta, documentId })
				const sequenceNumber = direction === 'back' ? head : head + 1
				if (sequenceNumber === 0) return undefined
				const entry = await tx
					.table<ChangeLogEntry>(TABLE_CHANGELOG)
					.where({ documentId, sequenceNumber })
					.first()
				if (!entry) return undefined
				const { creates, updates, deletes } = entry.operations
				if (direction === 'back') {
					// in reverse: the deleted records back, the records as they were before, the creates gone
					if (deletes.length > 0) await table.bulkPut(deletes)
					if (updates.length > 0) await table.bulkPut(updates.map((update) => update.before))
					if (creates.length > 0) await table.bulkDelete(creates.map((record) => record.id))
				} else {
					if (creates.length > 0) await table.bulkPut(creates)
					if (updates.length > 0) await table.bulkPut(updates.map((update) => update.after))
					if (deletes.length > 0) await table.bulkDelete(deletes.map((record) => record.id))
				}
				await setHead({ meta, documentId, value: direction === 'back' ? head - 1 : head + 1 })
				const version = await bumpVersion({ meta, documentId })
				return { operations: entry.operations, version }
			},
		})
	}

	async getHistoryStatus(documentId: string): Promise<{
		canUndo: boolean
		canRedo: boolean
		version: StoreVersion
	}> {
		return this.operation(async () => {
			const read = await this.read({
				tables: [TABLE_META, TABLE_CHANGELOG],
				run: async function statusAndVersion(tx) {
					const engine = await tx.table<EngineMetaRow>(TABLE_META).get(ENGINE_META_KEY)
					if (!engine) return undefined
					return historyStatusVersionedIn({ tx, documentId, engineId: engine.engineId })
				},
			})
			if (read) return read
			return this.inTransaction({
				tables: [TABLE_META, TABLE_CHANGELOG],
				run: async function statusAndDrawEngine(tx) {
					const engineId = await engineIdIn({ meta: tx.table(TABLE_META) })
					return historyStatusVersionedIn({ tx, documentId, engineId })
				},
			})
		})
	}

	async getChangeLog(documentId: string): Promise<ChangeLogEntry[]> {
		return this.operation(async () => {
			const entries = await this.read({
				tables: [TABLE_CHANGELOG],
				run: function changeLogInTransaction(tx) {
					return tx
						.table<ChangeLogEntry>(TABLE_CHANGELOG)
						.where({ documentId })
						.sortBy('sequenceNumber')
				},
			})
			return entries.filter(function applied(entry) {
				return entry.sequenceNumber !== DISCARDED_SEQUENCE
			})
		})
	}

	// --- Blob storage ---

	async addBlob(entry: BlobRecord, data: Blob): Promise<void> {
		return this.operation(async () => {
			// the registry this connection knows, once current: a document registered elsewhere meanwhile is known
			await this.currentConnection()
			invariantBlobOwnerKnown(this.knownDocuments, entry.documentId)
			const checked = toJsonCopy({ value: entry })
			const blobTableOf = blobTableName(entry.documentId)
			// a document removed meanwhile (its tables gone with it) refused DOCUMENT_NOT_REGISTERED
			await this.inTransaction({
				documentId: entry.documentId,
				tables: [TABLE_BLOBS, blobTableOf],
				run: async function addInTransaction(tx) {
					await tx.table<BlobRecord>(TABLE_BLOBS).put(checked)
					await tx.table<{ id: string; data: Blob }>(blobTableOf).put({ id: entry.id, data })
				},
			})
		})
	}

	async getBlob(blobId: string): Promise<{ entry: BlobRecord; data: Blob } | undefined> {
		return this.operation(async () => {
			// which document's table holds its data, read first; the entry and the data then read in one transaction
			const owner = await this.read({
				tables: [TABLE_BLOBS],
				run: async function ownerInTransaction(tx) {
					const entry = await tx.table<BlobRecord>(TABLE_BLOBS).get(blobId)
					return entry?.documentId
				},
			})
			if (owner === undefined) return undefined
			const blobTableOf = blobTableName(owner)
			// gated on the blob table it reads: gone with its document, the blob reads as absent
			return this.read({
				requiredTable: blobTableOf,
				tables: [TABLE_BLOBS, blobTableOf],
				onUnregistered: noBlob,
				run: async function blobInTransaction(tx) {
					const entry = await tx.table<BlobRecord>(TABLE_BLOBS).get(blobId)
					const row = await tx.table<{ id: string; data: Blob }>(blobTableOf).get(blobId)
					return entry && row ? { entry, data: row.data } : undefined
				},
			})
		})
	}

	async getBlobsByDocument(documentId: string): Promise<BlobRecord[]> {
		return this.operation(async () => {
			const all = await this.read({ tables: [TABLE_BLOBS], run: readAllBlobs })
			return all.filter(function attachedToTheDocument(blob) {
				return blob.attachedTo.some(function ofTheDocument(attached) {
					return attached.documentId === documentId
				})
			})
		})
	}

	async getBlobsByRecord(documentId: string, recordRef: string): Promise<BlobRecord[]> {
		return this.operation(async () => {
			const all = await this.read({ tables: [TABLE_BLOBS], run: readAllBlobs })
			return all.filter(function attachedToTheRecord(blob) {
				return blob.attachedTo.some(function ofTheRecord(attached) {
					return attached.documentId === documentId && attached.recordRef === recordRef
				})
			})
		})
	}

	async getStandaloneBlobs(): Promise<BlobRecord[]> {
		return this.operation(async () => {
			const all = await this.read({ tables: [TABLE_BLOBS], run: readAllBlobs })
			return all.filter(function attachedToNothing(blob) {
				return blob.attachedTo.length === 0
			})
		})
	}

	async attachBlob(blobId: string, ref: BlobAttachment): Promise<void> {
		return this.operation(async () => {
			await this.inTransaction({
				tables: [TABLE_BLOBS],
				run: async function attachInTransaction(tx) {
					const blobs = tx.table<BlobRecord>(TABLE_BLOBS)
					const entry = await blobs.get(blobId)
					if (!entry) {
						throwDialecteError('STORE_BLOB_NOT_FOUND', { detail: `Blob "${blobId}" not found` })
					}
					// the blob checked first, then the reference
					const checked = toJsonCopy({ value: ref })
					const exists = entry.attachedTo.some(function sameAttachment(attached) {
						return (
							attached.documentId === ref.documentId &&
							attached.recordRef === ref.recordRef &&
							attached.attribute === ref.attribute
						)
					})
					if (exists) return
					await blobs.update(blobId, { attachedTo: [...entry.attachedTo, checked] })
				},
			})
		})
	}

	async detachBlob(blobId: string, ref: { documentId: string; recordRef: string }): Promise<void> {
		return this.operation(async () => {
			await this.inTransaction({
				tables: [TABLE_BLOBS],
				run: async function detachInTransaction(tx) {
					const blobs = tx.table<BlobRecord>(TABLE_BLOBS)
					const entry = await blobs.get(blobId)
					if (!entry) {
						throwDialecteError('STORE_BLOB_NOT_FOUND', { detail: `Blob "${blobId}" not found` })
					}
					const attachedTo = entry.attachedTo.filter(function otherAttachment(attached) {
						return !(attached.documentId === ref.documentId && attached.recordRef === ref.recordRef)
					})
					await blobs.update(blobId, { attachedTo })
				},
			})
		})
	}

	async removeBlob(blobId: string): Promise<void> {
		return this.operation(async () => {
			// which document's table holds its data, read first: the removal reads the entry again in its own transaction
			const owner = await this.inTransaction({
				mode: 'r',
				tables: [TABLE_BLOBS],
				run: async function readOwner(tx) {
					const entry = await tx.table<BlobRecord>(TABLE_BLOBS).get(blobId)
					return entry?.documentId
				},
			})
			if (owner === undefined) return
			const blobTableOf = blobTableName(owner)
			await this.inTransaction({
				tables: [TABLE_BLOBS, blobTableOf],
				run: async function removeInTransaction(tx) {
					const blobs = tx.table<BlobRecord>(TABLE_BLOBS)
					// removed meanwhile: nothing left to remove
					if (!(await blobs.get(blobId))) return
					await tx.table<{ id: string }>(blobTableOf).delete(blobId)
					await blobs.delete(blobId)
				},
			})
		})
	}

	/**
	 * Expose the underlying Dexie instance.
	 * Useful for legacy compatibility layers and advanced testing.
	 */
	getDatabaseInstance(): Dexie {
		return this.db
	}

	/**
	 * One operation of the port: refused once the store is closed; counted while it runs, so a
	 * `close()` meanwhile lets it complete and closes the connection after it.
	 */
	private async operation<GenericResult>(
		run: () => Promise<GenericResult>,
	): Promise<GenericResult> {
		if (this.closed) throwStoreClosed({ storeName: this.name })
		// one started while this store's own destroy runs goes on once it has ended: it keeps that destroy
		// from nothing
		if (this.destroying) {
			while (this.destroying) await this.destroying.catch(ignoreDestroyOutcome)
			// closed while it waited: refused before it holds the store open again
			if (this.closed) throwStoreClosed({ storeName: this.name })
		}
		// counted open before it touches the database: its open hold asked (again after its own destroy, as a SQLite store
		// connects again on its next operation) or still pending (an open waiting for the lock another connection holds
		// alone - a destroy): never run while a destroy may delete the database under it; resolved at once once granted
		if (!this.holdsOpen()) {
			await this.holdOpen()
			// this store's own destroy started while it waited (not counted yet, its hold let go by that destroy): it
			// waits for the destroy to end and holds again, as one started during that destroy does
			if (this.destroying || !this.holdsOpen()) return this.operation(run)
		}
		// closed while it waited: refused, as one started after the close is
		if (this.closed) throwStoreClosed({ storeName: this.name })
		return this.tracked(run)
	}

	/**
	 * The store's own connection closed (a close, the last operation ending on a closed store): marked stale, so the next
	 * operation - one started before `open()` queues its reload included - makes the connection again first.
	 */
	private closeConnection(): void {
		this.db.close()
		this.stale = true
	}

	/** Counted while it runs; the last one to end on a closed store closes the connection. */
	private async tracked<GenericResult>(run: () => Promise<GenericResult>): Promise<GenericResult> {
		this.operations.start()
		try {
			return await run()
		} finally {
			// closed before `end` resolves a waiting open(), which then reopens
			if (this.operations.count === 1 && this.closed) this.closeConnection()
			this.operations.end()
		}
	}

	/** The import session's writes, checked as the file's and written in one step, then told written. */
	private async writeOwnSession(params: {
		documentId: string
		ops: Parameters<ImportTarget['writeSession']>[1]
		control: WriteSessionControl | undefined
		registered: DocumentRecord | undefined
	}): Promise<void> {
		const { documentId, ops, control, registered } = params
		await this.bulkWriteOwnImport({ documentId, ops, registered })
		tellSessionWritten({ ops, control })
	}

	/**
	 * The target the store's own import writes through: the import is one operation, so a `close()`
	 * after it started does not refuse the calls it makes (each still counted while it runs).
	 */
	private ownImportTarget(): ImportTarget {
		// the document this import registered: the only one it marks ready
		let registered: DocumentRecord | undefined
		return {
			registerDocument: (file) => {
				registered = file
				return this.tracked(() => this.registerDocumentUnguarded(file))
			},
			getDocument: (documentId) => this.tracked(() => this.getDocumentUnguarded(documentId)),
			markReady: (documentId) =>
				this.tracked(() => this.markReadyUnguarded({ documentId, registered })),
			removeDocument: (documentId) =>
				this.tracked(() => this.removeOwnImport({ documentId, registered })),
			bulkWrite: (documentId, ops) =>
				this.tracked(() => this.bulkWriteOwnImport({ documentId, ops, registered })),
			// every id held is looked up at each write: the session's are checked as the file's, written in one step
			writeSession: (documentId, ops, control) =>
				this.tracked(() => this.writeOwnSession({ documentId, ops, control, registered })),
		}
	}

	/**
	 * The store the open's sweep of unfinished imports goes through: the open is one operation, so a
	 * destroy of this store meanwhile, which waits for it, does not hold the sweep back.
	 */
	private ownSweepTarget(): Pick<Store, 'getDocuments' | 'getDocument' | 'removeDocument'> {
		return {
			getDocuments: () => this.tracked(() => this.getDocumentsUnguarded()),
			getDocument: (documentId) => this.tracked(() => this.getDocumentUnguarded(documentId)),
			removeDocument: (documentId) => this.tracked(() => this.removeDocumentUnguarded(documentId)),
		}
	}

	/**
	 * The source the store's own export reads through: the export is one operation, so a `close()` after it
	 * started does not refuse the reads it makes (each still counted while it runs).
	 */
	private ownExportSource(): ExportSource {
		return {
			getDocument: (documentId) => this.tracked(() => this.getDocumentUnguarded(documentId)),
			// counted afresh: a write through another connection is not in this connection's count
			count: (documentId) => this.tracked(() => this.countStored(documentId)),
			getByTagNameInDocument: (tagName, documentId) =>
				this.tracked(() => this.getByTagNameInDocumentUnguarded(tagName, documentId)),
			getMany: (ids, documentId) => this.tracked(() => this.getManyUnguarded(ids, documentId)),
			getExportVersion: (params) => this.tracked(() => this.getExportVersion(params)),
		}
	}

	private async registerDocumentUnguarded(file: DocumentRecord): Promise<void> {
		await this.withSchemaLock(async () => {
			if (this.stale) await this.reloadFromPersisted()
			// refused here for an id this connection knows; an id another connection registers meanwhile is
			// refused again in the add's transaction
			if (this.knownDocuments.has(file.id)) throwDocumentAlreadyRegistered({ documentId: file.id })
			const document = toJsonCopy({ value: file })
			// refused before the schema changes; checked again with the add, which no other write interleaves
			await this.assertPlaceFree({ document })
			this.knownDocuments.set(document.id, document)
			await this.reopenWithNewSchema()
			try {
				await this.db.transaction('rw!', TABLE_DOCUMENTS, async (tx) => {
					const documents = tx.table<StoredDocumentRow>(TABLE_DOCUMENTS)
					// the id first, as every registration refuses: a place refused below then names no other
					// connection's document of this id
					if (await documents.get(document.id)) {
						throwDocumentAlreadyRegistered({ documentId: document.id })
					}
					await this.assertPlaceFree({ document, documents })
					await documents.add(document)
				})
			} catch (failure) {
				if (toDialecteError(failure)?.key === 'DOCUMENT_PATH_TAKEN') {
					// a place taken meanwhile, no document of this id registered (checked in the same transaction):
					// the document and the table made for it go again; the refusal is what the caller is told,
					// whatever the drop does
					this.knownDocuments.delete(document.id)
					await this.reopenWithNewSchema({ drop: document.id }).catch(() => undefined)
				} else {
					// any other failure (an id another connection registered meanwhile, refused STORE_DUPLICATE_ID)
					// may name that document's tables: nothing is forgotten or dropped here, the registry is read
					// again at the next operation
					this.stale = true
				}
				throw failure
			}
		})
	}

	/**
	 * The document's path valid and its place free among the registered documents: read from `documents`, the table of
	 * the caller's transaction, when given.
	 */
	private async assertPlaceFree(params: {
		document: DocumentRecord
		documents?: Table<StoredDocumentRow>
	}): Promise<void> {
		const { document } = params
		const table = params.documents ?? this.db.table<StoredDocumentRow>(TABLE_DOCUMENTS)
		const documents = document.path === undefined ? [] : await table.toArray()
		assertDocumentPlace({ document, documents })
	}

	private async getDocumentsUnguarded(): Promise<DocumentRecord[]> {
		const rows = await this.read({
			tables: [TABLE_DOCUMENTS],
			run: function documentsInTransaction(tx) {
				return tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).toArray()
			},
		})
		return rows.map(withStatus)
	}

	private async getDocumentUnguarded(documentId: string): Promise<DocumentRecord | undefined> {
		const row = await this.read({
			tables: [TABLE_DOCUMENTS],
			run: function documentInTransaction(tx) {
				return tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).get(documentId)
			},
		})
		return row && withStatus(row)
	}

	private async updateDocumentUnguarded(
		documentId: string,
		updates: DocumentUpdates,
	): Promise<void> {
		const checked = toJsonCopy({ value: updates })
		// read, checked and written in one transaction: no other write of the registry lands in between
		const updated = await this.inTransaction({
			tables: [TABLE_DOCUMENTS],
			run: async function updateInTransaction(tx) {
				const documents = tx.table<StoredDocumentRow>(TABLE_DOCUMENTS)
				const held = await documents.get(documentId)
				if (!held) return undefined
				const document = applyDocumentUpdates({ document: withStatus(held), updates: checked })
				if (document.path !== held.path) {
					const placed = await documents.toArray()
					assertDocumentPlace({ document, documents: placed })
				}
				await documents.put(document)
				return document
			},
		})
		if (updated && this.knownDocuments.has(documentId)) {
			this.knownDocuments.set(documentId, updated)
		}
	}

	/** An imported document ready: refused `DOCUMENT_NOT_REGISTERED` once it is no longer the import's own, `importing`. */
	private async markReadyUnguarded(params: {
		documentId: string
		registered: DocumentRecord | undefined
	}): Promise<void> {
		const { documentId, registered } = params
		// read and marked in one transaction: a removal by another connection lands before or after, never between
		const ready = await this.inTransaction({
			tables: [TABLE_DOCUMENTS],
			run: async function markReadyInTransaction(tx) {
				const documents = tx.table<StoredDocumentRow>(TABLE_DOCUMENTS)
				const held = await documents.get(documentId)
				if (!held || !isOwnImporting({ held: withStatus(held), registered })) return undefined
				const document: DocumentRecord = { ...withStatus(held), status: 'ready' }
				await documents.put(document)
				return document
			},
		})
		if (!ready) throwDocumentNotRegistered({ documentId, what: 'its ready state' })
		if (this.knownDocuments.has(documentId)) this.knownDocuments.set(documentId, ready)
	}

	/**
	 * An import's records, into its own document only: refused `DOCUMENT_NOT_REGISTERED` once it is not (read just
	 * before the write, as for its removal).
	 */
	private async bulkWriteOwnImport(params: {
		documentId: string
		ops: Parameters<Store['bulkWrite']>[1]
		registered: DocumentRecord | undefined
	}): Promise<void> {
		const { documentId, ops, registered } = params
		await this.bulkWriteUnguarded(documentId, ops, { registered })
	}

	/**
	 * What a failed import leaves goes: its own document only, never one registered since under its id (read just
	 * before: a tab registering one in between is the local store's to live with until it moves to SQLite).
	 */
	private async removeOwnImport(params: {
		documentId: string
		registered: DocumentRecord | undefined
	}): Promise<void> {
		const { documentId, registered } = params
		const held = await this.inTransaction({
			mode: 'r',
			tables: [TABLE_DOCUMENTS],
			run: function readImported(tx) {
				return tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).get(documentId)
			},
		})
		if (!held || !isOwnImporting({ held: withStatus(held), registered })) return
		await this.removeDocumentUnguarded(documentId)
	}

	private async removeDocumentUnguarded(documentId: string): Promise<void> {
		try {
			await this.withSchemaLock(async () => {
				if (this.stale) await this.reloadFromPersisted()
				// One transaction: a reader sees the document whole or not registered, never half cleared
				// every table from the connection current as the transaction starts
				const db = this.db
				const tableName = this.resolveTableName(documentId)
				const blobTable = blobTableName(documentId)
				const ownTables = [tableName, blobTable].filter((name) =>
					db.tables.some((table) => table.name === name),
				)
				await db.transaction(
					'rw!',
					[...ownTables, TABLE_BLOBS, TABLE_CHANGELOG, TABLE_META, TABLE_DOCUMENTS],
					async function removeInTransaction(tx) {
						const meta = tx.table<ChangeLogMeta>(TABLE_META)
						// records and blob data first (O(1) table clears)
						for (const name of ownTables) await tx.table(name).clear()
						await tx.table<BlobRecord>(TABLE_BLOBS).where({ documentId }).delete()
						await tx.table<ChangeLogEntry>(TABLE_CHANGELOG).where({ documentId }).delete()
						// the version moves on and its row stays: a document registered again under the id goes on from it
						await bumpVersion({ meta, documentId })
						await meta.delete(`head:${documentId}`)
						await tx.table(TABLE_DOCUMENTS).delete(documentId)
					},
				)

				// Remove from memory and reopen (null table = Dexie drop)
				this.knownDocuments.delete(documentId)
				await this.reopenWithNewSchema({ drop: documentId })
			})
		} finally {
			this.recordCounts.delete(documentId)
		}
	}

	private async bulkWriteUnguarded(
		documentId: string,
		ops: { creates?: AnyRawRecord[]; updates?: RecordPatch[]; deletes?: string[] },
		ownImport?: { registered: DocumentRecord | undefined },
	): Promise<void> {
		try {
			const { updates, deletes } = ops
			// a document not registered refused first, in the order every store refuses: a check of the schema only
			await this.writeTable(documentId)
			// refused in the order every store answers in: a create that is not JSON, a taken id, then
			// a patch that is not JSON - of the patches that apply: one of a record the document does
			// not hold is skipped
			const creates = toStoredRecords({ records: ops.creates ?? [] })
			const recordName = this.resolveTableName(documentId)
			const perf = this.perf
			await this.inTransaction({
				documentId,
				tables: ownImport ? [TABLE_DOCUMENTS, TABLE_META] : [TABLE_META],
				run: async function bulkWriteInTransaction(tx) {
					// an import's records go into its own document only, read in the write's transaction
					if (ownImport) {
						const held = await tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).get(documentId)
						if (
							!held ||
							!isOwnImporting({ held: withStatus(held), registered: ownImport.registered })
						) {
							throwDocumentNotRegistered({ documentId, what: 'records' })
						}
					}
					const table = tx.table<AnyRawRecord>(recordName)
					const meta = tx.table<ChangeLogMeta>(TABLE_META)
					if (creates.length > 0) {
						await measured({
							perf,
							name: 'core::store::bulkWrite::add',
							work: function addCreates() {
								return addRecords({ table, creates, documentId })
							},
						})
					}
					if (updates?.length) {
						await measured({
							perf,
							name: 'core::store::bulkWrite::update',
							work: function applyPatches() {
								return patchRecords({ table, updates })
							},
						})
					}
					if (deletes?.length) {
						await measured({
							perf,
							name: 'core::store::bulkWrite::delete',
							work: function deleteRecords() {
								return table.bulkDelete(deletes)
							},
						})
					}
					await bumpVersion({ meta, documentId })
				},
			})
		} finally {
			this.recordCounts.delete(documentId)
		}
	}

	// --- Private helpers ---

	/**
	 * The document's version now: its count and the engine row read in one read transaction of `_meta`; a database
	 * with no engine row yet (written by a store never opened) has it drawn first.
	 */
	private async readVersionUnguarded(params: { documentId: string }): Promise<StoreVersion> {
		const { documentId } = params
		const read = await this.read({
			tables: [TABLE_META],
			run: async function versionInTransaction(tx) {
				const [engine, current] = await tx
					.table(TABLE_META)
					.bulkGet([ENGINE_META_KEY, versionKey(documentId)])
				return {
					engineId: (engine as EngineMetaRow | undefined)?.engineId,
					count: (current as ChangeLogMeta | undefined)?.value ?? 0,
				}
			},
		})
		if (read.engineId !== undefined) return { engineId: read.engineId, count: read.count }
		// a database no store opened yet: its engine row drawn through the gate, add-if-absent
		const engineId = await this.inTransaction({
			tables: [TABLE_META],
			run: function drawInTransaction(tx) {
				return engineIdIn({ meta: tx.table(TABLE_META) })
			},
		})
		return { engineId, count: read.count }
	}

	/**
	 * The database's engine id: its `_meta` row read first; drawn, add-if-absent in a read-write transaction, only when
	 * none is there - an open that finds it writes nothing. Each transaction takes its table from the connection it runs
	 * on, at the moment it starts: a second open of the store may reload the connection between the two (a table of the
	 * connection before is refused by the one after). Called by the reload only, under the schema lock: never through
	 * the gate (a gated call inside the lock would wait for itself).
	 */
	private async ensureEngineRow(): Promise<string> {
		const reading = this.db
		const held: EngineMetaRow | undefined = await reading.transaction(
			'r!',
			TABLE_META,
			function readEngineRow(tx) {
				return tx.table(TABLE_META).get(ENGINE_META_KEY)
			},
		)
		if (held) return held.engineId
		const drawing = this.db
		return drawing.transaction('rw!', TABLE_META, function drawEngineRow(tx) {
			return engineIdIn({ meta: tx.table(TABLE_META) })
		})
	}

	/** How many writes a `ready` document has taken, read with its registry row in one transaction. */
	private async getExportVersion(params: { documentId: string }): Promise<number | undefined> {
		const { documentId } = params
		return this.read({
			tables: [TABLE_DOCUMENTS, TABLE_META],
			run: async function exportVersionInTransaction(tx) {
				const row = await tx.table<StoredDocumentRow>(TABLE_DOCUMENTS).get(documentId)
				if (!row || withStatus(row).status !== 'ready') return undefined
				return (await tx.table<ChangeLogMeta>(TABLE_META).get(versionKey(documentId)))?.value ?? 0
			},
		})
	}

	/**
	 * The count kept, when the document is still at the version it was counted at (read with it in one transaction):
	 * a write through another connection moves the version, so the records are counted again.
	 */
	private countUnguarded(documentId: string): Promise<number> {
		const recordName = this.resolveTableName(documentId)
		const counts = this.recordCounts
		return this.read({
			documentId,
			tables: [TABLE_META],
			onUnregistered: noCount,
			run: async function countAtVersion(tx) {
				const at =
					(await tx.table<ChangeLogMeta>(TABLE_META).get(versionKey(documentId)))?.value ?? 0
				const known = counts.get(documentId)
				if (known?.at === at) return known.count
				const count = await tx.table<AnyRawRecord>(recordName).count()
				counts.set(documentId, { count, at })
				return count
			},
		})
	}

	private countStored(documentId: string): Promise<number> {
		const recordName = this.resolveTableName(documentId)
		return this.read({
			documentId,
			tables: [],
			onUnregistered: noCount,
			run: function countInTransaction(tx) {
				return tx.table<AnyRawRecord>(recordName).count()
			},
		})
	}

	private getByTagNameInDocumentUnguarded(
		tagName: string,
		documentId: string,
	): Promise<AnyRawRecord[]> {
		const recordName = this.resolveTableName(documentId)
		return this.read({
			documentId,
			tables: [],
			onUnregistered: noRecords,
			run: function tagInTransaction(tx) {
				return tx.table<AnyRawRecord>(recordName).where({ tagName }).toArray()
			},
		})
	}

	private getManyUnguarded(
		ids: string[],
		documentId: string,
	): Promise<(AnyRawRecord | undefined)[]> {
		const recordName = this.resolveTableName(documentId)
		return this.read({
			documentId,
			tables: [],
			onUnregistered: function noneOfThem() {
				return ids.map(noRecord)
			},
			run: function manyInTransaction(tx) {
				return tx.table<AnyRawRecord>(recordName).bulkGet(ids)
			},
		})
	}

	/** Build Dexie stores object from current knownDocuments */
	private buildStores(options?: { drop?: string }): Record<string, string | null> {
		const stores: Record<string, string | null> = {
			[TABLE_DOCUMENTS]: buildDexieSchema(DOCUMENTS_SCHEMA),
			[TABLE_CHANGELOG]: buildDexieSchema(CHANGELOG_SCHEMA),
			[TABLE_META]: buildDexieSchema(META_SCHEMA),
			[TABLE_BLOBS]: buildDexieSchema(BLOBS_SCHEMA),
		}
		const blobDataSchema = buildDexieSchema(BLOB_DATA_SCHEMA)
		for (const fId of this.knownDocuments.keys()) {
			stores[this.resolveTableName(fId)] = this.dexieRecordSchema
			stores[blobTableName(fId)] = blobDataSchema
		}
		// Null out a dropped table (Dexie convention for table removal)
		if (options?.drop) {
			stores[this.resolveTableName(options.drop)] = null
			stores[blobTableName(options.drop)] = null
		}
		return stores
	}

	/** Close DB, bump version, reopen with updated schema */
	private async reopenWithNewSchema(options?: { drop?: string }): Promise<void> {
		this.perf.start('core::store::reopenSchema')
		try {
			this.db.close()
			await tick()
			this.schemaVersion++
			this.db = new Dexie(this.name)
			this.db.version(this.schemaVersion).stores(this.buildStores(options))
			this.attachVersionChangeHandler()
			await this.db.open()
			// Persist schema version
			await this.db.table(TABLE_META).put({ key: 'schemaVersion', value: this.schemaVersion })
			this.stale = false
		} finally {
			this.perf.stop('core::store::reopenSchema')
		}
	}

	/**
	 * (Re)build this connection from persisted state: read the document registry
	 * and schema version written by any realm, then open the main connection with
	 * the full set of per-document tables. Used on open() and to self-heal after a
	 * foreign schema change (see attachVersionChangeHandler / ensureCurrentSchema).
	 */
	private async reloadFromPersisted(): Promise<void> {
		this.recordCounts.clear()
		if (this.db.isOpen()) {
			this.db.close()
			await tick()
		}

		// Bootstrap: open with system tables only to read existing state
		const bootstrap = new Dexie(this.name)
		bootstrap.version(1).stores({
			[TABLE_DOCUMENTS]: buildDexieSchema(DOCUMENTS_SCHEMA),
			[TABLE_CHANGELOG]: buildDexieSchema(CHANGELOG_SCHEMA),
			[TABLE_META]: buildDexieSchema(META_SCHEMA),
			[TABLE_BLOBS]: buildDexieSchema(BLOBS_SCHEMA),
		})

		try {
			await bootstrap.open()
			const rows: StoredDocumentRow[] = await bootstrap.table(TABLE_DOCUMENTS).toArray()
			const files = rows.map(withStatus)
			const meta = await bootstrap.table(TABLE_META).get('schemaVersion')
			bootstrap.close()

			// Persisted registry is the source of truth - replace, don't merge, so a
			// removal in another realm is reflected here too.
			this.knownDocuments = new Map(files.map((f) => [f.id, f]))
			this.schemaVersion = meta?.value ?? 1
		} catch {
			// Fresh DB - no existing data
			bootstrap.close()
		}

		// Open with full schema (all known file tables)
		this.db = new Dexie(this.name)
		this.db.version(this.schemaVersion).stores(this.buildStores())
		this.attachVersionChangeHandler()
		await this.db.open()
		await this.ensureEngineRow()
		this.stale = false
	}

	/**
	 * Release this connection when another realm/connection upgrades the shared
	 * schema (e.g. a document imported elsewhere adds an xel_<id> table). Closing
	 * unblocks the other connection's upgrade; the stale flag makes the next data
	 * access self-heal via ensureCurrentSchema.
	 */
	private attachVersionChangeHandler(): void {
		this.db.on('versionchange', () => {
			this.db.close()
			this.stale = true
		})
	}

	/**
	 * Guard run before every data access. Cheap no-op unless a foreign schema
	 * change flagged this connection stale, in which case it rebuilds the
	 * connection from persisted state before the access proceeds.
	 */
	private async ensureCurrentSchema(): Promise<void> {
		if (!this.stale) return
		await this.withSchemaLock(async () => {
			if (this.stale) await this.reloadFromPersisted()
		})
	}

	/** Serialize schema-changing operations */
	private withSchemaLock(fn: () => Promise<void>): Promise<void> {
		this.schemaLock = this.schemaLock.then(fn, fn)
		return this.schemaLock
	}

	/**
	 * Resolve the Dexie table name for a documentId.
	 */
	private resolveTableName(documentId: string): string {
		return recordTableName(documentId)
	}

	/**
	 * A transaction on the store's connection once no reload of it runs (every reload holds the schema lock) and it is
	 * current: the connection and the tables taken in the step that starts the transaction, `run` handed that
	 * connection - never a table of a connection reloaded or closed meanwhile. With `documentId`, its record table is
	 * in the transaction too; a document the connection does not hold is refused `DOCUMENT_NOT_REGISTERED` (or answered
	 * `onUnregistered`). A connection closed under the transaction (a reload taking the lock in that very step, a
	 * versionchange from another tab) aborts it before it writes anything: it is run once more, on the connection made
	 * again. Never called from inside `withSchemaLock` (the reload, a registration, a removal): it waits for the lock,
	 * so a call there would wait for itself.
	 */
	private inTransaction<GenericAnswer>(
		params: StoreTransactionParams<GenericAnswer>,
	): Promise<GenericAnswer> {
		return this.runTransaction({ params, retried: false })
	}

	/** `inTransaction` in read mode: a read on the current connection, made again once if it closes under the read. */
	private read<GenericAnswer>(
		params: DistributiveOmit<StoreTransactionParams<GenericAnswer>, 'mode'>,
	): Promise<GenericAnswer> {
		return this.inTransaction({ ...params, mode: 'r' })
	}

	/** `inTransaction`, `retried` once a connection closed under its first run. */
	private async runTransaction<GenericAnswer>(attempt: {
		params: StoreTransactionParams<GenericAnswer>
		retried: boolean
	}): Promise<GenericAnswer> {
		const { params, retried } = attempt
		const { mode = 'rw', documentId, tables, run, onUnregistered } = params
		await this.currentConnection()
		const db = this.db
		const scope = [...tables]
		if (documentId !== undefined) {
			const recordName = this.resolveTableName(documentId)
			if (!db.tables.some((table) => table.name === recordName)) {
				if (onUnregistered) return onUnregistered()
				throwDocumentNotRegistered({ documentId, what: 'records' })
			}
			scope.unshift(recordName)
		}
		// a table of the transaction that may be gone with its document: answered `onUnregistered` then
		if (
			params.requiredTable !== undefined &&
			!db.tables.some((table) => table.name === params.requiredTable)
		) {
			return params.onUnregistered()
		}
		try {
			// a transaction of its own (`!`), never one the zone of another call holds; `run` is handed it, so each request
			// of a table it takes lands there whatever zone a native await resumes in - a table of the connection finds its
			// transaction through Dexie's zone only, which a busy page can lose: that request then runs on its own and the
			// transaction, left with nothing to do, commits under the call
			return await db.transaction(`${mode}!`, scope, async function runInTransaction(tx) {
				return run(tx)
			})
		} catch (thrown) {
			if (retried || !closedUnder({ thrown, db })) throw thrown
			// nothing written: the connection is made again (a reload under way gives its own), the write run once more
			if (this.db === db) this.stale = true
			return this.runTransaction({ params, retried: true })
		}
	}

	/**
	 * Settled once no reload of the connection runs and it is current: a versionchange landing while the schema lock was
	 * waited for (the connection made stale) is reloaded before anything takes the connection.
	 */
	private async currentConnection(): Promise<void> {
		await this.ensureCurrentSchema()
		await this.schemaLock.catch(ignoreSchemaFailure)
		if (this.stale) await this.currentConnection()
	}

	/** The record table of a document to write; a document that is not registered takes no write. */
	private async writeTable(documentId: string): Promise<Table<AnyRawRecord>> {
		const table = await this.recordTable(documentId)
		if (!table) throwDocumentNotRegistered({ documentId, what: 'records' })
		return table
	}

	/**
	 * The record table of a document, once this connection is current - or nothing when the
	 * document is not in the store (never registered, or removed here or in another realm): a read
	 * of it answers empty, it is not a backend error.
	 */
	private async recordTable(documentId: string): Promise<Table<AnyRawRecord> | undefined> {
		// once no reload runs: the table list read is never the one of a connection a reload is replacing
		await this.currentConnection()
		const tableName = this.resolveTableName(documentId)
		if (!this.db.tables.some((table) => table.name === tableName)) return undefined
		return this.db.table<AnyRawRecord>(tableName)
	}
}

async function historyStatusIn(params: {
	tx: Transaction
	documentId: string
}): Promise<{ canUndo: boolean; canRedo: boolean }> {
	const { tx, documentId } = params
	const head = await getHead({ meta: tx.table<ChangeLogMeta>(TABLE_META), documentId })
	const next = await tx
		.table<ChangeLogEntry>(TABLE_CHANGELOG)
		.where({ documentId, sequenceNumber: head + 1 })
		.first()
	return { canUndo: head > 0, canRedo: next !== undefined }
}

async function historyStatusVersionedIn(params: {
	tx: Transaction
	documentId: string
	engineId: string
}): Promise<{
	canUndo: boolean
	canRedo: boolean
	version: StoreVersion
}> {
	const { tx, documentId, engineId } = params
	const value = await historyStatusIn({ tx, documentId })
	const row = await tx.table<ChangeLogMeta>(TABLE_META).get(versionKey(documentId))
	return { ...value, version: { engineId, count: row?.value ?? 0 } }
}

/** The document's history head, read from `meta` (the `_meta` table of the transaction or connection reading it). */
async function getHead(params: {
	meta: Table<ChangeLogMeta>
	documentId: string
}): Promise<number> {
	const row: ChangeLogMeta | undefined = await params.meta.get(`head:${params.documentId}`)
	return row?.value ?? 0
}

/** The document's history head written, in `meta` (the `_meta` table of the write's transaction). */
async function setHead(params: {
	meta: Table<ChangeLogMeta>
	documentId: string
	value: number
}): Promise<void> {
	await params.meta.put({ key: `head:${params.documentId}`, value: params.value })
}

/**
 * A write landed on the document: its version moves on, in `meta` (the `_meta` table of the write's transaction);
 * answers the version it moved to.
 */
async function bumpVersion(params: {
	meta: Table<ChangeLogMeta>
	documentId: string
}): Promise<StoreVersion> {
	const { meta, documentId } = params
	const key = versionKey(documentId)
	const current: ChangeLogMeta | undefined = await meta.get(key)
	const count = (current?.value ?? 0) + 1
	await meta.put({ key, value: count })
	const engineId = await engineIdIn({ meta })
	return { engineId, count }
}

/** What a read of a document the connection does not hold answers: no record. */
function noRecord(): undefined {
	return undefined
}

/** No records. */
function noRecords(): AnyRawRecord[] {
	return []
}

/** A count of 0. */
function noCount(): number {
	return 0
}

/** No blob. */
function noBlob(): undefined {
	return undefined
}

/** Every blob entry of the project. */
function readAllBlobs(tx: Transaction): Promise<BlobRecord[]> {
	return tx.table<BlobRecord>(TABLE_BLOBS).toArray()
}

/** `work` measured under `name`: its stop told however it ends, so an aborted transaction leaves no open measure. */
async function measured<GenericAnswer>(params: {
	perf: Perf
	name: string
	work: () => Promise<GenericAnswer>
}): Promise<GenericAnswer> {
	const { perf, name, work } = params
	perf.start(name)
	try {
		return await work()
	} finally {
		perf.stop(name)
	}
}

/**
 * The patches that apply (of records the table holds), checked as one list as every store checks them, written back:
 * a patch that is not JSON refuses them all.
 */
async function patchRecords(params: {
	table: Table<AnyRawRecord>
	updates: RecordPatch[]
}): Promise<void> {
	const { table, updates } = params
	try {
		const held = await table.bulkGet(updates.map((patch) => patch.recordId))
		const applying = updates.filter((_patch, index) => held[index] !== undefined)
		const checked = toJsonCopy({ value: applying })
		const patched = new Map<string, AnyRawRecord>()
		for (const record of held) if (record) patched.set(record.id, record)
		for (const patch of checked) {
			const record = patched.get(patch.recordId)
			if (record) patched.set(patch.recordId, applyRecordPatch({ record, patch }))
		}
		await table.bulkPut([...patched.values()])
	} catch (error) {
		if (toDialecteError(error)) throw error
		throwDialecteError('STORE_BULK_UPDATE_FAILED', {
			detail: error instanceof Error ? error.message : String(error),
			cause: error instanceof Error ? error : undefined,
		})
	}
}

/** Whether a write's transaction failed because its connection was closed under it: it wrote nothing. */
function closedUnder(params: { thrown: unknown; db: Dexie }): boolean {
	const { thrown, db } = params
	return thrown instanceof Error && thrown.name === 'DatabaseClosedError' && !db.isOpen()
}

/** A reload that failed is its own caller's to report: a write waiting for the lock only waits for it to end. */
function ignoreSchemaFailure(): void {}

/** Yield one microtask to let IndexedDB release connections */
function tick(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0))
}

/**
 * Add records to a document's table: an id the document already holds refuses the whole batch
 * (`STORE_DUPLICATE_ID`, the transaction around it rolls back); any other failure is
 * `STORE_BULK_ADD_FAILED`.
 */
async function addRecords(params: {
	table: Table<AnyRawRecord>
	creates: AnyRawRecord[]
	documentId: string
}): Promise<void> {
	const { table, creates, documentId } = params
	try {
		await table.bulkAdd(creates)
	} catch (error) {
		const cause = error instanceof Error ? error : undefined
		const duplicates = duplicateKeyPositions(error)
		if (duplicates) {
			// a failed row whose id an earlier row of the batch already gives is a repeat; any other
			// failed row's id is held by the document
			const failed = duplicates.map((position) => ({ position, id: creates[position].id }))
			function isRepeat(row: { position: number; id: string }): boolean {
				return creates.findIndex((record) => record.id === row.id) < row.position
			}
			throwDuplicateRecordIds({
				documentId,
				held: failed.filter((row) => !isRepeat(row)).map((row) => row.id),
				repeated: failed.filter(isRepeat).map((row) => row.id),
				cause,
			})
		}
		throwDialecteError('STORE_BULK_ADD_FAILED', {
			detail: error instanceof Error ? error.message : String(error),
			cause,
		})
	}
}

/**
 * IndexedDB refuses an existing key with a ConstraintError, one per failed row of a bulk add: the
 * positions of those rows, or nothing when the failure is another one.
 */
function duplicateKeyPositions(error: unknown): number[] | undefined {
	if (!(error instanceof Dexie.BulkError)) return undefined
	const positions = Object.entries(error.failuresByPos)
		.filter(([, failure]) => failure.name === 'ConstraintError')
		.map(([position]) => Number(position))
	return positions.length > 0 ? positions : undefined
}

/** The records as they are before an update, every one of them: an absent one refuses the commit. */
async function snapshotBefore(params: {
	table: Table<AnyRawRecord>
	updates: AnyRawRecord[]
	documentId: string
}): Promise<AnyRawRecord[]> {
	const { table, updates, documentId } = params
	if (updates.length === 0) return []
	const found = await table.bulkGet(updates.map((record) => record.id))
	return found.map((before, index) => {
		if (!before) throwRecordToUpdateNotFound({ documentId, recordId: updates[index].id })
		return before
	})
}

function invariantBlobOwnerKnown(known: Map<string, DocumentRecord>, documentId: string): void {
	if (!known.has(documentId)) throwDocumentNotRegistered({ documentId, what: 'a blob' })
}

/** A row stored before `status` existed is a finished import: it reads as `ready`. */
function withStatus(row: StoredDocumentRow): DocumentRecord {
	return row.status ? (row as DocumentRecord) : { ...row, status: 'ready' }
}

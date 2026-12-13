// ————— Motore outfit 2.0 —————
// Funzioni pure (nessun accesso al database): girano nella pagina, in un Worker e nei test.
export { compose, describe, alternatives, type Proposal, type ComposeResult, type ComposeOpts, type Alternative } from './search'
export { CREATIVITY, VARIATIONS, type Creativity, type VariationKind, type EngineInput } from './ctx'
export { FORMULAS, formulaById, type Formula } from './formulas'
export type { Breakdown } from './score'

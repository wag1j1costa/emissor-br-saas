export type ReferenceKind =
  | 'lc116'
  | 'municipal_service'
  | 'cfop'
  | 'cst_csosn'
  | 'pis_cofins'
  | 'ipi'
  | 'ibs_cbs'
  | 'ncm'
  | 'cnae'
  | 'municipality'
  | 'medication';

export interface ReferenceOption {
  value: string;
  label: string;
  sublabel?: string;
  meta?: Record<string, unknown>;
}

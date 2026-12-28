export type EventStatus = "ALERT" | "WATCH" | "CLEAR";
export type DataSourceMode = "verified-snapshot" | "live-api" | "external-esa";

export interface ShapItem {
  feature: string;
  label: string;
  value: number;
  shap: number;
}

export interface EncounterState {
  pc: number;
  miss_m: number;
  sig_major_m: number;
  sig_minor_m: number;
  m2: [number, number];
  C2: [[number, number], [number, number]];
  mahalanobis: number;
}

export interface LidarTaskEntry {
  object: string;
  status: string;
  site?: string;
  time?: string;
  n?: number;
}

export interface TruthInfo {
  miss_m: number;
  category: "COLLISION" | "NEAR-MISS" | "SAFE" | string;
}

export interface ConjunctionEvent {
  id: number;
  i: number;
  j: number;
  name_i: string;
  name_j: string;
  type_i: string;
  type_j: string;
  protected: boolean;
  tca: string;
  hours_to_tca: number;
  rel_speed_kms: number;
  status: EventStatus;
  ai_prob: number | null;
  shap: ShapItem[];
  before: EncounterState;
  after: EncounterState;
  tasked: boolean;
  lidar: LidarTaskEntry[];
  in_baseline_alerts: boolean;
  truth: TruthInfo;
}

export interface BaselineAlert {
  name_i: string;
  name_j: string;
  tca: string;
  miss_km: number;
  truth: TruthInfo;
}

export interface SensorSite {
  name: string;
  kind: "radar" | "optical" | "lidar" | string;
  lat: number;
  lon: number;
}

export interface ScoreMetrics {
  alerts: number;
  false_alerts: number;
  false_alerts_per_day: number;
  collisions: number;
  collisions_caught: number;
  dangerous: number;
  dangerous_caught: number;
  collision_recall: number;
  precision: number;
}

export interface MetaData {
  epoch: string;
  t_now: string;
  window_end: string;
  seed: number;
  n_objects: number;
  n_protected: number;
  n_by_type: Record<string, number>;
  source: string;
  sensor_counts: Record<string, number>;
  n_observed: number;
  sites: SensorSite[];
  accuracy: {
    median_err_now_fused_km: number;
    median_err_now_catalog_km: number;
    median_err_24h_fused_km: number;
    median_err_24h_catalog_km: number;
    frac_within_3sigma_now: number;
  };
  screen_stats: {
    n_objects: number;
    brute_force_pairs: number;
    kdtree_pairs: number;
  };
  n_screened_fused: number;
  n_uncertain: number;
  n_tasked: number;
  n_task_no_pass: number;
  threshold: number;
  cfg: {
    seed: number;
    n_objects: number;
    epoch: string;
    dt: number;
    track_hours: number;
    window_hours: number;
    collision_km: number;
    threat_km: number;
    baseline_alert_km: number;
    screen_km: number;
    hbr_km: number;
    pc_alert: number;
    pc_task_low: number;
    task_sigma_km: number;
    lidar_budget: number;
    min_task_lead_min: number;
  };
  scores: {
    baseline: ScoreMetrics;
    fusion_pc: ScoreMetrics;
    fusion_pc_lidar: ScoreMetrics;
    full?: ScoreMetrics;
  };
}

export interface AggregateScore {
  alerts: number;
  false_alerts: number;
  collisions: number;
  collisions_caught: number;
  dangerous: number;
  dangerous_caught: number;
  n_scenarios: number;
  alerts_per_day: number;
  false_alerts_per_day: number;
  collision_recall: number;
  precision: number;
}

export interface BenchmarkData {
  test_seeds: number[];
  train_seeds: number[];
  n_objects: number;
  aggregate: {
    baseline: AggregateScore;
    fusion_pc: AggregateScore;
    fusion_pc_lidar: AggregateScore;
    full?: AggregateScore;
  };
  per_scenario: Array<Record<string, ScoreMetrics>>;
  threshold: number;
  accuracy_demo: MetaData["accuracy"];
  screen_stats_demo: MetaData["screen_stats"];
}

export interface EsaMetricBlock {
  alerts: number;
  caught: number;
  missed: number;
  false_alerts: number;
  true_negatives: number;
  precision: number;
  recall: number;
  f1: number;
  f2: number;
}

export interface EsaSummaryData {
  source_label: string;
  doi: string;
  license: string;
  raw_cdms_present: boolean;
  train_events: number;
  train_high: number;
  test_events: number;
  test_high: number;
  prior_shift_ratio: number;
  rule_1e6: EsaMetricBlock;
  model_own_thr: EsaMetricBlock;
  model_top_178: EsaMetricBlock;
  f2_diff_95ci: { mean: number; lo: number; hi: number };
  pr_auc_model: number;
  pr_auc_rule: number;
  brier_raw: number;
  brier_bayes_oracle: number;
  ece_raw: number;
  ece_bayes_oracle: number;
  transitions_esa: {
    stayed_high: number;
    cleared_high_to_low: number;
    escalated_low_to_high: number;
    stayed_low: number;
    clear_rate_given_init_high: number;
    escalation_rate_given_init_low: number;
  };
  transitions_syn: {
    stayed_high: number;
    cleared_high_to_low: number;
    escalated_low_to_high: number;
    stayed_low: number;
    clear_rate_given_init_high: number;
    escalation_rate_given_init_low: number;
  };
}

export interface AnomalyRow {
  dv: number;
  direction: "along" | "cross" | "radial" | string;
  burns: number;
  detected: number;
  median_delay_h: number | null;
}

export interface AnomalyTableData {
  rows: AnomalyRow[];
  false_flags: number;
  object_days: number;
  seeds: number[];
  window: number;
  threshold: number;
}

export interface AnomalyDemoResult {
  name: string;
  seed: number;
  n_objects: number;
  dv: number;
  direction: string;
  threshold: number;
  settle_h: number;
  burn_h: number;
  flag_h: number | null;
  detected: boolean;
  delay_h: number | null;
  false_flags: number;
  series: ([number, number] | string)[];
  err_before_m: number;
  err_end_m: number;
}

export interface LoadedSdaBundle {
  mode: DataSourceMode;
  meta: MetaData;
  events: ConjunctionEvent[];
  baseline: BaselineAlert[];
  benchmark: BenchmarkData;
  esa: EsaSummaryData | null;
  anomaly: AnomalyTableData | null;
}

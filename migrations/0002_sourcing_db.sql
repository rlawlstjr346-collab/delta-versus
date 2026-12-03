-- 1계층 정형 벤치마크 DB (Geekbench 6 + Notebookcheck + Blender CC0 + 자동 보강 적재)
CREATE TABLE IF NOT EXISTS chip_benchmarks (
  chip_key TEXT NOT NULL,
  part TEXT NOT NULL CHECK (part IN ('cpu', 'gpu')),
  display_name TEXT NOT NULL,
  cores_info TEXT,
  gb6_single REAL,
  gb6_multi REAL,
  gb6_opencl REAL,
  gb6_metal REAL,
  gb6_vulkan REAL,
  cinebench_r23_multi REAL,
  timespy_graphics REAL,
  blender_median REAL,
  source_url TEXT NOT NULL,
  source_name TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (chip_key, part)
);

CREATE INDEX IF NOT EXISTS idx_chip_benchmarks_part ON chip_benchmarks(part);

-- 2계층 한↔영 브랜드 · 시리즈 · 모델코드 별칭 사전 (Wikidata + Wikipedia 시드)
CREATE TABLE IF NOT EXISTS alias_dictionary (
  alias_key TEXT PRIMARY KEY,
  alias_text TEXT NOT NULL,
  canonical_en TEXT NOT NULL,
  brand TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('brand', 'series', 'model', 'code')),
  en_wiki_title TEXT,
  ko_wiki_title TEXT,
  wikidata_qid TEXT,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alias_canonical ON alias_dictionary(canonical_en);

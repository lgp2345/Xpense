import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const firstMigration = "20260704154322_pink_sauron";
const firstHash = "ddb4761829e97154667c6f07f4a0e2183b0194e33545a73d86949ae8234d41c0";
const reviewedHashes: Record<string, string> = {
  "20261226163340_print_templates":
    "4d3224fa785be777c68df19ce57fe055a25ad72181222fc37890c3e8c1c9cb9f",
  "20261230021822_ai_usage": "8d543bf47c599bcae64b08161e37c7ff929049cee900e0b4edc435a42c4b040d",
  "20261230021729_ai_prices": "d9db490f3c9dc297a1bdac9f95a82bcc0ef32bb2451e52792385ab51448c84fd",
  "20261229230503_ai_subscriptions":
    "e65f371173f0917eaf82814878b6e3556f8df132846b4f88dde109eec25375d3",
  "20261229230432_ai_permissions_and_menus":
    "38ffae08957399711ad2884191c5c79556603b8aec287ca0932e4908069098c5",
  "20261213045251_chat_trace": "47098ae3d2f7b2be680d3a7e3e055dbd17cfa54f8fe3c07db288703822b194b7",
  "20261213044705_chat_batches": "6a24faf8cb08f94d12daa3c3b77d00c18696a6fbc52ecca4ad8d2be6eb78b573",
  "20261212211038_chat_task_restore":
    "5597d0ea56739dce1a15a51ba543cf1baef0ee0176951c53d09c1238b48019c4",
  "20261212210827_chat_executions":
    "57d70f32f6a16b16679f3a0c873a2bcf9c3f136a171f7f5ba3ea28e12ff6060e",
  "20261212210550_chat_tasks": "66b476d0791768f947ea6998f1617e36a02d56f07f31753316f004e3161712c3",
  "20261212210048_chat_read_replay":
    "6fdc92481277da955457432ce2750a917232647801da2c0e01301314fa680a99",
  "20261212205713_chat_stop_reason":
    "89d790f31eb34a37069da2943cbe059915e33b2ba1126474ee2b9179bbeb07f0",
  "20261212204746_chat_snapshots":
    "579e62b1839984012c5ab176713e25d6378c0c72b2550bb90861978ef921c723",
  "20261212203714_chat_organization_binding":
    "257a4c6c2c0fdcb07f8fed0f57444694c6e487292cd5049ff8a842a2924b13e9",
  "20261211000424_platform_operation_logs":
    "ae8f0b5a65e8e310b334ace9cfa1c74e5b0f56be455aaee1a6183cb43c93c1ac",
  "20261209233742_system_logs": "0acd284a8c9e2e20f55c86b8089fdc35591944992c539bbdef7f2369ef5466dc",
  "20261203234004_ai_chat_selection":
    "1212ca0ddc3cb52050adf748ceb7dd327e99093f1e32396a6f3a291e1f75f40c",
  "20261203043448_ai_chat_reply_access":
    "2cbcf95533d421fedeb66f245e47b84d2e374358adabbd8ab7a00c44377cd991",
  "20261201165526_ai_chat": "09569dcc7a535c8d39cdfb3eb2177951ca430c3ce6f0baf3bc141103344c7c1c",
  "20261106160038_personal_bookkeeping_phase_a":
    "aada30f50e883be2cab4ea87de7f93eeca0a740ebfa6ef6e3b037cc19ebd369c",
  "20261026055429_remove_bookkeeping":
    "71690d247ef962ef1c063fcbfa8d21755110584b1a53eec52bc8f9c7dcac6c5a",
  "20261023135954_member_usernames_and_multiple_roles":
    "707e42031337ad747884b1b9aee31f5442746efe5437eadb78211412c43cdaaf",
  "20261023002049_organization_settings_menus":
    "8729852735c4ef6f7929cf9d2466df6830a1a0c8470ca151e0cf37175ce6cb66",
  "20261022083504_organization_management":
    "0ca0d4cad18c8dd980f03f5d91aab188bfa58bde321c0f94d39768a069ba5fd1",
  "20261018155703_rental_finance_permission_menus":
    "2ba2154fce2a1197900f6f1e6c499a86c3fd71c1d3ed0d238780dff50a9cbf4f",
  "20261008054606_rental_period_billing":
    "4e5e998959075559c4cc7bb1ce707884c33c8c6791ec97e60aba9db1f5928aef",
  "20261008055426_rental_period_billing_lifecycle":
    "eafe15c8e05024097203d4f85eb70baff15b8830ae687732a64227bd0eef984d",
  "20261011014246_remove_rental_meter_reading_dates":
    "b6f0cc24dbf259779bacfde0445b11944857d7e7a5a3bfaa2d8f9b2c46657986",
  "20261008091410_rental_period_billing_constraints":
    "8c47af5a66ee8752e65bddac6ba5081f97b56ed3cada04c5aa091a9334b3be64",
  "20261002133352_rental_charge_collection":
    "1a2a2cb8dcde660a60c2876f1eae7a1e075592c64627f1c8f433064f1e040fb2",
  "20261005104010_contract_local_datetime":
    "77b0fac1caabbc0dbfbf31622db9d4e63cf949a641dcd1225ff2a5ca911a66de",
  "20260704154322_pink_sauron": "ddb4761829e97154667c6f07f4a0e2183b0194e33545a73d86949ae8234d41c0",
  "20260808230632_moaning_ken_ellis":
    "538a7c537df23fad60eb80df94e7930e4dd2de364d7143cb8cb45a802fc56b3a",
  "20260810230000_organization_menus":
    "7e39808416f0f2dc380cdf5a70787798a930db80143c8e53ec1931f78171f765",
  "20260816153926_marvelous_butterfly":
    "ac96b862799f01d7badab7170d97ee813be8554c98a1f3c1c916f6dae5cd6cc9",
  "20260823120651_old_hellcat": "3f8b06eeca8ab5162b2154098272a9ec092580e6ad7bf2617803fac7cadd77f3",
  "20260825234401_rental_properties_spaces":
    "d4c7957f9fbecb3ee774da6e92e02d8df6af748698c7cb95a07e3c6fda011269",
  "20260829233247_rental_tenants_contracts":
    "376fa56d70cb0f871a76d1bea60b401a8c1deab8fb26ae23bbd4f25989edb099",
  "20260831010030_opposite_chamber":
    "5ef9363df93cf8fa3ce6538c1eb41d40f4a8765cb656e20e55ada76c493c9505",
  "20260902160457_spooky_infant_terrible":
    "51ae1b22c3a88460bddfd8a8d7de1cfbe2479b1594684b020c5ed0c3fb27ebdf",
  "20260927161043_rental_billing":
    "59d412b2ad55d39a4406cad250a02db17cb798609a1e3411e8a84461bee5ac4a",
  "20260928035119_rental_billing_scope":
    "f8421cb988dd0c4d37985e71e5cb79cb3555013585e72c0465d9f62af6b3bab4",
  "20260928154635_rental_monthly_enums":
    "d04e76d3208e8a6bc5efe69ebc8985ccbb6a94f3a0c4284c94ab754f66fdf1d4",
  "20260929014516_rental_monthly_finance":
    "0bdfa436cfd78be643be31e2286854f88ccd1e681481bcb19da37660d296c3a5",
  "20261001131738_rental_monthly_permissions":
    "030399877c3f3f1b2ccac1fc52d22a2f891e9eda58a383e433fa60ccd28021b6",
};

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

/** 测试 helper 只接受本次随机生成的独立命名空间。 */
export function assertRentalTestSchema(name: string): void {
  if (!/^rental_finance_test_[a-f0-9]{32}$/.test(name)) throw new Error("非法租赁测试 schema");
}

/** 连接配置与 DDL 许可分开；拒绝 URL 覆盖客户端的隔离启动参数。 */
export function rentalTestDatabaseUrl(env: NodeJS.ProcessEnv): string | null {
  const value = env.RENTAL_MIGRATION_TEST_DATABASE_URL?.trim() || env.DATABASE_URL?.trim();
  if (!value || env.RENTAL_FINANCE_TEST_DDL_APPROVED !== "isolated-schema") return null;
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("测试库连接格式无效");
  }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) throw new Error("测试库协议无效");
  if (!["localhost", "127.0.0.1", "[::1]", "::1", "db", "postgres"].includes(parsed.hostname))
    throw new Error("测试仅允许本地数据库目标");
  const protectedParameters = [
    "search_path",
    "options",
    "application_name",
    "statement_timeout",
    "lock_timeout",
    "idle_in_transaction_session_timeout",
  ];
  if (
    [...parsed.searchParams.keys()].some((key) => protectedParameters.includes(key.toLowerCase()))
  ) {
    throw new Error("拒绝测试连接参数覆盖");
  }
  return value;
}

/** 只在临时副本移入已核对的17处命名空间；原文件、排序、断点及 runner 不变。 */
export async function copyRentalMigrationCorpus(
  schema: string,
  legacyOnly: boolean | string = false,
) {
  assertRentalTestSchema(schema);
  const root = fileURLToPath(new URL("../db/migrations/", import.meta.url));
  const names = (await readdir(root)).filter((name) => /^\d{14}_/.test(name)).sort();
  if (
    names.length !== 45 ||
    names[0] !== firstMigration ||
    names.at(-1) !== "20261230021822_ai_usage"
  ) {
    throw new Error("迁移目录已变化，须重新核对演练范围");
  }
  const folder = await mkdtemp(join(tmpdir(), "xpense-rental-migrations-"));
  const entries = [];
  for (const name of names) {
    if (typeof legacyOnly === "string" && name > legacyOnly) continue;
    if (legacyOnly === true && name > "20260928035119_rental_billing_scope") continue;
    const originalPath = join(root, name, "migration.sql");
    const original = await readFile(originalPath, "utf8");
    if (reviewedHashes[name] !== sha(original)) throw new Error("迁移内容偏离已评审演练语料");
    let copied = original;
    if (name === firstMigration) {
      if (sha(original) !== firstHash || original.split('"public".').length !== 18) {
        throw new Error("首段迁移不匹配已评审 SHA 与17处限定名");
      }
      copied = original.replaceAll('"public".', `"${schema}".`);
      if (copied.replaceAll(`"${schema}".`, '"public".') !== original)
        throw new Error("命名空间改写不可逆");
    } else if (/\bpublic\s*\.|"public"\s*\./i.test(original)) {
      throw new Error("后续迁移出现未评审共享命名空间");
    }
    await mkdir(join(folder, name));
    await writeFile(join(folder, name, "migration.sql"), copied);
    entries.push({ name, originalPath, originalHash: sha(original), copiedHash: sha(copied) });
  }
  return { folder, entries };
}

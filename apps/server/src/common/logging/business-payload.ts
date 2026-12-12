import { types } from "node:util";

// 即使业务脱敏关闭，也不复制凭证、身份资料、支付卡和密钥字段。
const credentials =
  /password|passwd|passphrase|passcode|pwd|token|jwt|authorization|cookie|secret|apikey|privatekey|signingkey|encryptionkey|lookupkey|accesskey|credential|captcha|verificationcode|verifycode|smscode|onetimecode|sessionid|sessionkey|databaseurl|connectionstring|密钥|私钥|密码|口令|验证码|校验码|令牌/i;
const identity =
  /bankcard|cardno|cardnumber|creditcard|debitcard|bankaccount|idcard|identityno|identitynumber|documentnumber|documentaddress|nationalid|身份证|银行卡/i;
const excluded =
  /^(?:key|auth|headers|session|hash|salt|phone|mobile|email|birthdate|gender|ethnicity|ip|tojson|proto|constructor|prototype)$|(?:otp|cvv|cvc|dsn|ciphertext)$/i;
const secretValue =
  /\bbearer\s+|\bbasic\s+[a-z0-9+/=]{8,}|-----BEGIN|(?:postgres(?:ql)?|mysql|redis|mongodb(?:\+srv)?|amqps?):\/\/|:\/\/[^/\s]{1,256}@|[?&](?:key|signature|sig)=|\bsk-[\w-]{6,}|\beyJ[\w-]+\.[\w-]+\.|\b(?:otp|cvv|cvc|dsn)\b/iu;
const personalValue = /(?:\d[ -]?){13,}|1[3-9]\d{9}|[\w.+-]{1,128}@[\w.-]+\.[a-z]{2,}/iu;
const hidden = "[已隐藏]";

function sensitive(text: string, field = false) {
  const normalized = text
    .replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .normalize("NFKC")
    .replace(/[\u200b-\u200d\ufeff]/gu, "");
  const compact = normalized.replace(/[\s_.-]/gu, "");
  if (field && /^(?:input|output|max|total|completion|prompt)tokens$/i.test(compact)) return false;
  return (
    (field && excluded.test(compact)) ||
    credentials.test(compact) ||
    identity.test(compact) ||
    secretValue.test(normalized) ||
    personalValue.test(normalized)
  );
}

/** 只拷贝普通数据属性，先过滤再做字节截断，避免调用业务对象的 getter 或 toJSON。 */
export function businessPayload(input: unknown): unknown {
  const seen = new WeakSet<object>();
  let remaining = 4096;
  function visit(value: unknown, depth: number, key = ""): unknown {
    if (depth > 8 || --remaining < 0) return undefined;
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
      const text = String(value);
      const amount = /amountMinor$/i.test(key) && /^-?\d+$/.test(text);
      if (!amount && sensitive(text)) return hidden;
      return typeof value === "number" ? value : text.replaceAll("\0", "");
    }
    if (
      typeof value !== "object" ||
      types.isProxy(value) ||
      seen.has(value) ||
      ArrayBuffer.isView(value)
    )
      return undefined;
    if (types.isDate(value))
      return Number.isFinite(Date.prototype.getTime.call(value))
        ? Date.prototype.toISOString.call(value)
        : null;
    seen.add(value);
    const read = (name: string) => Object.getOwnPropertyDescriptor(value, name)?.value;
    if (Array.isArray(value)) {
      const result: unknown[] = [];
      for (let i = 0; i < Math.min(value.length, 100) && remaining > 0; i++)
        result.push(visit(read(String(i)), depth + 1) ?? null);
      return result;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== null && proto !== Object.prototype) return undefined;
    const result: Record<string, unknown> = Object.create(null);
    for (const name of Object.keys(value)) {
      if (remaining <= 0) break;
      if (name.includes("\0") || sensitive(name, true)) continue;
      const child = visit(read(name), depth + 1, name);
      if (child !== undefined) result[name] = child;
    }
    return result;
  }
  return visit(input, 0);
}

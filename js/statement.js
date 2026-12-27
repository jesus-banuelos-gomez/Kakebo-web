async function extract(file) {
  const pdf = await import("../assets/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = new URL(
    "../assets/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const task = pdf.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    useWasm: false,
    disableFontFace: true,
    verbosity: 0,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) throw Error();
    const rows = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const lines = [];
      for (const part of items) {
        if (!part.str?.trim()) continue;
        const y = part.transform[5];
        let line = lines.find((l) => Math.abs(y - l.y) < 2.3);
        if (!line) {
          line = { y, items: [] };
          lines.push(line);
        }
        line.items.push(part);
      }
      for (const line of lines.sort((a, b) => b.y - a.y))
        rows.push(
          line.items
            .sort((a, b) => a.transform[4] - b.transform[4])
            .map((x) => x.str)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim(),
        );
    }
    return rows;
  } finally {
    await task.destroy();
  }
}
const moneyText = /\$\s*([\d,]+\.\d{2})/;
const toCents = (x) => Number(x.replace(/[,.]/g, ""));
const months = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const datePattern = /(\d{2})-([a-z]{3})-(\d{4})/i;
function date(s) {
  const m = datePattern.exec(s);
  if (!m) return "";
  const month = months.indexOf(m[2].toLowerCase()) + 1;
  return month ? m[3] + "-" + String(month).padStart(2, "0") + "-" + m[1] : "";
}
function clean(s) {
  return s
    .split(";")[0]
    .replace(/\bTarjeta.*$/i, "")
    .replace(/\d{4,}/g, "")
    .trim()
    .slice(0, 80);
}
export function parseStatement(rows) {
  const text = rows
    .join(" ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  function value(re) {
    const hit = re.exec(text);
    if (!hit) return null;
    const m = moneyText.exec(
      text.slice(hit.index + hit[0].length, hit.index + hit[0].length + 42),
    );
    return m ? toCents(m[1]) : null;
  }
  const cut = date(text.split(/fecha de corte\s*:/i)[1]?.slice(0, 42) || "");
  const label = text.search(/fecha limite de pago\s*:/i);
  const due = label < 0 ? "" : date(text.slice(label - 25, label + 65));
  const result = {
    cut,
    due,
    statement: value(/saldo deudor total\s*:/i),
    limit: value(/limite de credito\s*:/i),
    full:
      value(/PAGO PARA NO GENERAR INTERESES\s+(?=\$)/) ??
      value(/pago para no generar intereses\s*:/i),
    minimum: value(/pago minimo\s*:/i),
    combined: value(/pago minimo\s*\+[^:]{1,55}meses:/i),
    deferred: value(/saldo cargos? a meses\s*:/i),
  };
  if (
    !/BBVA/i.test(text) ||
    !cut ||
    !due ||
    due < cut ||
    [result.limit, result.statement, result.full, result.minimum].some(
      (v) => !Number.isSafeInteger(v),
    )
  )
    throw Error(
      "Formato BBVA no reconocido. Usa un estado de tarjeta con texto legible.",
    );
  const plans = [];
  for (const row of rows) {
    const m = row.match(
      /^(\d{2}-[a-z]{3}-\d{4})\s+(.+?)\s*\$\s*([\d,]+\.\d{2})\s*\$\s*([\d,]+\.\d{2})\s*\$\s*([\d,]+\.\d{2})\s+(\d+)\s+de\s+(\d+)\s+0(?:\.00)?\s*%/i,
    );
    if (!m) continue;
    const [, when, name, original, amount, quota, index, total] = m;
    if (!toCents(amount)) continue;
    const description = clean(name),
      billed = Number(index),
      term = Number(total);
    const conflict = rows.some((s) => {
      const charge = s.match(
        /^\d{2}-\w{3}-\d{4} \d{2}-\w{3}-\d{4} (\d+) DE (\d+) (.*?)\s*\+\s*\$/i,
      );
      return (
        charge &&
        Number(charge[1]) > billed &&
        Number(charge[2]) === term &&
        clean(charge[3]) === description &&
        !rows.some(
          (other) =>
            other.includes("$") &&
            clean(other.slice(12)).startsWith(description) &&
            new RegExp(
              "\\b" + Number(charge[1]) + " de " + term + "\\s+0",
            ).test(other),
        )
      );
    });
    plans.push({
      description,
      bought: date(when),
      original: toCents(original),
      amount: toCents(amount),
      quota: toCents(quota),
      billed,
      term,
      months: term - billed,
      conflict: conflict || term <= billed,
    });
  }
  return { ...result, plans };
}
export async function readStatement(file) {
  if (file.size > 12000000) throw Error("Selecciona un PDF de hasta 12 MB.");
  let rows;
  try {
    rows = await extract(file);
  } catch {
    throw Error(
      "No pude leer el PDF. Usa un documento BBVA con texto, sin contraseña y de hasta 40 páginas.",
    );
  }
  return parseStatement(rows);
}

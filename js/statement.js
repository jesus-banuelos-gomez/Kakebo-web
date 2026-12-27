import { validDate } from "./ledger.js";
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
        let line = lines.find((l) => Math.abs(y - l.y) <= 4);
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
const toCents = (x) => Number(x.replace(/[,.]/g, ""));
const months = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const normalize = (s) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u200b-\u200f\ufeff]/g, "")
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
function date(s) {
  const m = /(\d{1,2})[-/.]([a-z]{3,10}|\d{1,2})[-/.](\d{4})/i.exec(s);
  if (!m) return "";
  const month =
    Number(m[2]) ||
    months.indexOf(m[2].slice(0, 3).toLowerCase().replace("set", "sep")) + 1;
  const result =
    m[3] + "-" + String(month).padStart(2, "0") + "-" + m[1].padStart(2, "0");
  return validDate(result) ? result : "";
}
export const labels = {
  cut: "Fecha de corte",
  due: "Fecha límite de pago",
  limit: "Límite de crédito",
  statement: "Deuda total al corte",
  full: "Pago para no generar intereses",
  minimum: "Pago mínimo",
};
function clean(s) {
  return s
    .split(";")[0]
    .replace(/\bTarjeta.*$/i, "")
    .replace(/\d{4,}/g, "")
    .trim()
    .slice(0, 80);
}
export function parseStatement(rows) {
  // El PDF puede fragmentar etiquetas y separar importes por notas al pie.
  rows = rows.map(normalize).filter(Boolean);
  const lines = rows.map((s) => s.toLowerCase().replace(/\s/g, ""));
  const text = lines.join("");
  if (text.length < 30)
    throw Error(
      "El PDF no contiene suficiente texto. Elige el PDF original de la tarjeta, no una captura.",
    );
  function field(label, parse) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i],
        hit = label.exec(line);
      if (!hit) continue;
      const tail = line.slice(hit.index + hit[0].length);
      const result = parse(tail);
      if (result != null && result !== "") return result;
      if (!/^[:\d]*$/.test(tail)) continue;
      const candidates = [lines[i - 1], lines[i + 1]]
        .filter(
          (s) =>
            s &&
            /^\d{0,2}(?:\$|(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo),?|\d{1,2}[-/.])/.test(
              s,
            ),
        )
        .map(parse)
        .filter((v) => v != null && v !== "");
      if (candidates.length === 1) return candidates[0];
    }
    return null;
  }
  function price(s) {
    const m = /^:?\d{0,2}(?:mxn)?\$([\d,]+\.\d{2})(?!\d)/.exec(s);
    return m ? toCents(m[1]) : null;
  }
  const cut =
    field(/fechadecorte/, date) ||
    date(
      text.match(/periodo:\d{1,2}[-/.][a-z0-9]+[-/.]\d{4}al(.{0,18})/)?.[1] ||
        "",
    );
  const due = field(/fechalimitedepago/, date);
  // En BBVA el CAT y la tasa anual comparten renglón, en ese orden.
  const header = lines.findIndex((line) =>
    line.includes("cat:tasadeinteresanualvariable"),
  );
  const rates =
    header < 0
      ? []
      : lines
          .slice(header, header + 5)
          .map((line) =>
            /^\d+(?:\.\d+)?%siniva(\d+(?:\.\d{1,2})?)%$/.exec(line),
          )
          .filter(Boolean);
  const result = {
    rate: rates.length === 1 ? Number(rates[0][1]) : null,
    interest: field(/^montodeintereses(?:\d{1,2})?\+/, price),
    cut,
    due: due && due > cut ? due : null,
    statement: field(/saldodeudortotal/, price),
    limit: field(/limitedecredito/, price),
    full: field(/pagoparanogenerarintereses/, price),
    minimum: field(/pagominimo(?!\+|mas)/, price),
    combined: field(
      /pagominimo(?:\+|mas)comprasycargos?diferidosameses/,
      price,
    ),
    deferred: field(/saldocargos?ameses/, price),
  };
  const missing = Object.keys(labels).filter(
    (k) => result[k] == null || result[k] === "",
  );
  const evidence = [
    "fechadecorte",
    "fechalimitedepago",
    "saldodeudortotal",
    "pagoparanogenerarintereses",
    "mesessinintereses",
    "limitedecredito",
  ].filter((t) => text.includes(t)).length;
  if (!text.includes("bbva") || evidence < 2)
    throw Error(
      "No identifiqué una tarjeta BBVA. Revisa que sea el PDF original de tarjeta de crédito. Señales de formato: " +
        evidence +
        " de 6.",
    );
  const plans = [];
  for (const raw of rows) {
    const row = raw
      .replace(/(\d{2})\s*-\s*([a-z]{3})\s*-\s*(\d{4})/i, "$1-$2-$3")
      .replace(/\s*([,.])\s*(?=\d)/g, "$1")
      .replace(/(\d)\s*de\s*(\d)/gi, "$1 de $2")
      .replace(/0\.00\s+%/g, "0.00%");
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
  return { ...result, plans, missing };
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

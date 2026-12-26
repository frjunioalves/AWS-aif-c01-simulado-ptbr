#!/usr/bin/env node
/**
 * Auditor de integridade para questions.json (AWS AIF-C01 PT-BR).
 *
 * Uso:
 *   node audit-questions.mjs                  # Audita questions.json
 *   node audit-questions.mjs --update-metadata # Recalcula contagens e SHA-256 após edições válidas
 */
import fs from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const FILE_PATH = path.resolve(process.cwd(), "questions.json");
const UPDATE_METADATA = process.argv.includes("--update-metadata");

const VALID_DOMAINS = new Set([1, 2, 3, 4, 5]);
const VALID_TYPES = new Set(["single", "multi", "ordering", "matching"]);
const VALID_TASKS = new Set([
  "1.1", "1.2", "1.3",
  "2.1", "2.2", "2.3",
  "3.1", "3.2", "3.3", "3.4",
  "4.1", "4.2",
  "5.1", "5.2"
]);

function canonicalQuestion(q) {
  const out = {
    id: q.id,
    domain: q.domain,
    taskStatement: q.taskStatement,
    type: q.type,
    question: q.question,
    options: q.options
  };
  if (q.type === "matching") {
    out.targets = q.targets;
    out.correctMatches = q.correctMatches;
  } else if (q.type === "ordering") {
    out.correctOrder = q.correctOrder;
  } else {
    out.answer = q.answer;
  }
  out.explanation = q.explanation;
  out.services = q.services;
  out.lastVerified = q.lastVerified;
  return out;
}

function computeHash(questions) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(questions.map(canonicalQuestion)))
    .digest("hex");
}

function computeStats(questions) {
  const countsByDomain = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  const countsByType = { single: 0, multi: 0, ordering: 0, matching: 0 };
  for (const q of questions) {
    if (countsByDomain[String(q.domain)] !== undefined) countsByDomain[String(q.domain)]++;
    if (countsByType[q.type] !== undefined) countsByType[q.type]++;
  }
  return { totalQuestions: questions.length, countsByDomain, countsByType };
}

function main() {
  if (!fs.existsSync(FILE_PATH)) {
    console.error(`❌ Arquivo não encontrado: ${FILE_PATH}`);
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(FILE_PATH, "utf8"));
  } catch (err) {
    console.error(`❌ JSON inválido em ${FILE_PATH}: ${err.message}`);
    process.exit(1);
  }

  const errors = [];
  const warnings = [];

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    errors.push("Raiz do arquivo deve ser um objeto { metadata, questions }.");
  }

  const questions = Array.isArray(data?.questions) ? data.questions : null;
  if (!questions || questions.length === 0) {
    errors.push("Campo 'questions' deve ser um array não vazio.");
  }

  if (questions) {
    const seenIds = new Set();
    const seenStems = new Map();

    questions.forEach((q, idx) => {
      const ref = q?.id ? `${q.id} (#${idx + 1})` : `#${idx + 1}`;

      if (!q || typeof q !== "object") {
        errors.push(`[${ref}] Item não é um objeto.`);
        return;
      }

      // ID
      if (typeof q.id !== "string" || !/^aif-q\d{3,}$/.test(q.id)) {
        errors.push(`[${ref}] ID inválido: ${JSON.stringify(q.id)}`);
      } else if (seenIds.has(q.id)) {
        errors.push(`[${ref}] ID duplicado.`);
      } else {
        seenIds.add(q.id);
      }

      // Domain & Task Statement
      if (!VALID_DOMAINS.has(q.domain)) {
        errors.push(`[${ref}] Domínio inválido: ${q.domain}`);
      }
      if (typeof q.taskStatement !== "string" || !VALID_TASKS.has(q.taskStatement)) {
        errors.push(`[${ref}] taskStatement inválido: ${JSON.stringify(q.taskStatement)}`);
      } else if (VALID_DOMAINS.has(q.domain) && !q.taskStatement.startsWith(`${q.domain}.`)) {
        errors.push(`[${ref}] taskStatement '${q.taskStatement}' não corresponde ao domínio ${q.domain}.`);
      }

      // Type
      if (!VALID_TYPES.has(q.type)) {
        errors.push(`[${ref}] Tipo inválido: ${JSON.stringify(q.type)}`);
        return;
      }

      // Stem & Explanation
      if (typeof q.question !== "string" || q.question.trim().length < 10) {
        errors.push(`[${ref}] Enunciado ausente ou curto demais.`);
      } else {
        const normStem = q.question.trim().toLowerCase();
        if (seenStems.has(normStem)) {
          warnings.push(`[${ref}] Enunciado idêntico ao de ${seenStems.get(normStem)}.`);
        } else {
          seenStems.set(normStem, q.id);
        }
      }

      if (typeof q.explanation !== "string" || q.explanation.trim().length < 10) {
        errors.push(`[${ref}] Explicação ausente ou curta demais.`);
      }

      // Options
      if (!q.options || typeof q.options !== "object" || Array.isArray(q.options)) {
        errors.push(`[${ref}] Campo 'options' inválido.`);
        return;
      }
      const optKeys = Object.keys(q.options);
      if (optKeys.length < 2) {
        errors.push(`[${ref}] Menos de 2 alternativas em 'options'.`);
      }
      for (const k of optKeys) {
        if (!/^[A-E]$/.test(k)) {
          errors.push(`[${ref}] Chave de opção inválida: '${k}'.`);
        }
        if (typeof q.options[k] !== "string" || !q.options[k].trim()) {
          errors.push(`[${ref}] Alternativa '${k}' vazia.`);
        }
      }

      // Type-specific answer checks
      if (q.type === "single") {
        if (typeof q.answer !== "string" || !optKeys.includes(q.answer)) {
          errors.push(`[${ref}] 'answer' (${JSON.stringify(q.answer)}) não existe em options [${optKeys.join(", ")}].`);
        }
        if ("correctOrder" in q || "targets" in q || "correctMatches" in q) {
          errors.push(`[${ref}] Campos incompatíveis com tipo 'single'.`);
        }
      } else if (q.type === "multi") {
        if (!Array.isArray(q.answer) || q.answer.length < 2) {
          errors.push(`[${ref}] 'answer' de múltipla escolha deve ser array com >= 2 itens.`);
        } else {
          if (new Set(q.answer).size !== q.answer.length) {
            errors.push(`[${ref}] 'answer' contém letras duplicadas.`);
          }
          for (const a of q.answer) {
            if (!optKeys.includes(a)) {
              errors.push(`[${ref}] Resposta '${a}' não existe em options.`);
            }
          }
        }
        if ("correctOrder" in q || "targets" in q || "correctMatches" in q) {
          errors.push(`[${ref}] Campos incompatíveis com tipo 'multi'.`);
        }
      } else if (q.type === "ordering") {
        if (!Array.isArray(q.correctOrder)) {
          errors.push(`[${ref}] 'correctOrder' ausente ou inválido.`);
        } else {
          const sameLen = q.correctOrder.length === optKeys.length;
          const unique = new Set(q.correctOrder).size === q.correctOrder.length;
          const allExist = q.correctOrder.every(k => optKeys.includes(k));
          if (!sameLen || !unique || !allExist) {
            errors.push(`[${ref}] 'correctOrder' deve ser uma permutação exata de [${optKeys.join(", ")}].`);
          }
        }
        if ("answer" in q || "targets" in q || "correctMatches" in q) {
          errors.push(`[${ref}] Campos incompatíveis com tipo 'ordering'.`);
        }
      } else if (q.type === "matching") {
        if (!q.targets || typeof q.targets !== "object" || Array.isArray(q.targets)) {
          errors.push(`[${ref}] 'targets' ausente ou inválido.`);
        } else if (!q.correctMatches || typeof q.correctMatches !== "object" || Array.isArray(q.correctMatches)) {
          errors.push(`[${ref}] 'correctMatches' ausente ou inválido.`);
        } else {
          const tKeys = Object.keys(q.targets);
          for (const tk of tKeys) {
            if (!/^[1-9]$/.test(tk) || typeof q.targets[tk] !== "string" || !q.targets[tk].trim()) {
              errors.push(`[${ref}] Target inválido '${tk}'.`);
            }
          }
          const mKeys = Object.keys(q.correctMatches);
          const mVals = Object.values(q.correctMatches);
          if (mKeys.length !== optKeys.length || !optKeys.every(k => mKeys.includes(k))) {
            errors.push(`[${ref}] 'correctMatches' deve mapear exatamente todas as chaves de 'options'.`);
          }
          if (new Set(mVals).size !== tKeys.length || !mVals.every(v => tKeys.includes(v))) {
            errors.push(`[${ref}] 'correctMatches' deve mapear bijetivamente para 'targets'.`);
          }
        }
        if ("answer" in q || "correctOrder" in q) {
          errors.push(`[${ref}] Campos incompatíveis com tipo 'matching'.`);
        }
      }

      // Services & lastVerified
      if (!Array.isArray(q.services) || q.services.some(s => typeof s !== "string" || !s.trim())) {
        errors.push(`[${ref}] 'services' deve ser array de strings não vazias.`);
      }
      if (typeof q.lastVerified !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(q.lastVerified)) {
        errors.push(`[${ref}] 'lastVerified' inválido (esperado YYYY-MM-DD): ${JSON.stringify(q.lastVerified)}`);
      }
    });

    // Metadata & SHA-256 audit
    const stats = computeStats(questions);
    const actualHash = computeHash(questions);

    if (UPDATE_METADATA) {
      if (errors.length > 0) {
        console.error(`❌ Corrija os ${errors.length} erro(s) antes de atualizar os metadados:`);
        errors.forEach(e => console.error(`  - ${e}`));
        process.exit(1);
      }
      const normalized = {
        $schema: "./questions.schema.json",
        metadata: {
          exam: data.metadata?.exam || "AWS Certified AI Practitioner (AIF-C01)",
          language: data.metadata?.language || "pt-BR",
          source: data.metadata?.source || "CloudCertPrep",
          version: data.metadata?.version || "1.0.0",
          ...stats,
          sha256: actualHash
        },
        questions: questions.map(canonicalQuestion)
      };
      fs.writeFileSync(FILE_PATH, JSON.stringify(normalized, null, 2) + "\n", "utf8");
      console.log(`✅ Metadados e SHA-256 atualizados em ${path.basename(FILE_PATH)}`);
      console.log(`   Total: ${stats.totalQuestions} | Domínios: ${JSON.stringify(stats.countsByDomain)} | Tipos: ${JSON.stringify(stats.countsByType)}`);
      console.log(`   SHA-256: ${actualHash}`);
      return;
    }

    const meta = data?.metadata;
    if (!meta || typeof meta !== "object") {
      errors.push("Objeto 'metadata' ausente.");
    } else {
      if (meta.totalQuestions !== stats.totalQuestions) {
        errors.push(`metadata.totalQuestions (${meta.totalQuestions}) != real (${stats.totalQuestions}).`);
      }
      if (JSON.stringify(meta.countsByDomain) !== JSON.stringify(stats.countsByDomain)) {
        errors.push(`metadata.countsByDomain diverge do real (${JSON.stringify(stats.countsByDomain)}).`);
      }
      if (JSON.stringify(meta.countsByType) !== JSON.stringify(stats.countsByType)) {
        errors.push(`metadata.countsByType diverge do real (${JSON.stringify(stats.countsByType)}).`);
      }
      if (meta.sha256 !== actualHash) {
        errors.push(`metadata.sha256 (${meta.sha256}) != calculado (${actualHash}). Execute com --update-metadata após revisar suas alterações.`);
      }
    }

    if (warnings.length) {
      console.warn(`⚠️  ${warnings.length} aviso(s):`);
      warnings.forEach(w => console.warn(`  - ${w}`));
    }

    if (errors.length) {
      console.error(`❌ Auditoria FALHOU com ${errors.length} erro(s):`);
      errors.forEach(e => console.error(`  - ${e}`));
      process.exit(1);
    }

    console.log(`✅ Auditoria APROVADA: ${stats.totalQuestions} questões íntegras.`);
    console.log(`   Domínios: D1=${stats.countsByDomain["1"]} | D2=${stats.countsByDomain["2"]} | D3=${stats.countsByDomain["3"]} | D4=${stats.countsByDomain["4"]} | D5=${stats.countsByDomain["5"]}`);
    console.log(`   Tipos:    single=${stats.countsByType.single} | multi=${stats.countsByType.multi} | ordering=${stats.countsByType.ordering} | matching=${stats.countsByType.matching}`);
    console.log(`   SHA-256:  ${actualHash}`);
  }
}

main();

# AWS Certified AI Practitioner (AIF-C01) — Simulado PT-BR

Aplicação web estática e responsiva (desktop e mobile) para preparação para o exame **AWS Certified AI Practitioner (AIF-C01)** em **Português (PT-BR)**, com banco de **419 questões** separado em JSON auditável.

## Referência e Créditos

O banco de questões deste projeto é baseado e traduzido a partir do projeto **CloudCertPrep**:

- **CloudCertPrep:** https://github.com/nastaso/cloudcertprep

## Funcionalidades

- **Modo Prática (Estudo):** feedback imediato com explicação comentada, filtros por domínio, tipo de questão, favoritas, erradas e não respondidas.
- **Modo Simulado (Prova Real):** cronômetro regressivo, distribuição proporcional oficial pelos 5 domínios AWS (20% / 24% / 28% / 14% / 14%), marcação para revisão e pontuação estimada (100–1000, nota de corte 700).
- **4 formatos oficiais da prova:** Escolha Única (`single`), Múltipla Escolha (`multi`), Ordenação (`ordering`) e Associação (`matching`).
- **Interface Mobile-First:** cabeçalho compacto fixo, barra inferior na zona do polegar, mapa de questões em *bottom sheet*, gestos de *swipe* e *drag-and-drop* por toque, tema claro/escuro e persistência local no navegador (`localStorage`).

## Estrutura do Projeto

- [`index.html`](./index.html) — Aplicação web (HTML/CSS/JS) que carrega dinamicamente `questions.json`.
- [`questions.json`](./questions.json) — Banco completo com as 419 questões em PT-BR, metadados de contagem e checksum SHA-256.
- [`questions.schema.json`](./questions.schema.json) — JSON Schema (Draft 2020-12) para validação das questões.
- [`audit-questions.mjs`](./audit-questions.mjs) — Script Node.js (sem dependências externas) para auditoria de integridade do banco.

## Como Executar Localmente

Inicie um servidor HTTP simples na raiz do repositório:

```bash
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000` no navegador.

> **Dica (uso offline sem servidor):** se abrir `index.html` diretamente via `file://`, a própria interface exibirá um botão para selecionar o arquivo `questions.json` localmente.

## Auditoria do Banco de Questões

Para verificar a integridade estrutural, gabaritos, contagens e checksum SHA-256 de `questions.json`:

```bash
node audit-questions.mjs
```

Após editar ou adicionar questões válidas em `questions.json`, atualize os metadados e o SHA-256 com:

```bash
node audit-questions.mjs --update-metadata
```

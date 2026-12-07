import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { flipForCase, parseStructuredJson, renderHtml, renderOutputCard, runDeterministicChecks, runOllama, summarizeChecks, wordCount } from '../bin/maestrobench';

test('wordCount counts words across newlines', () => {
  assert.equal(wordCount('Hello world\n\nSecond line.'), 4);
  assert.equal(wordCount(''), 0);
});

test('flipForCase is deterministic per seed and case id', () => {
  const first = flipForCase('case-1', 'seed-42');
  assert.equal(flipForCase('case-1', 'seed-42'), first);
  assert.equal(typeof first, 'boolean');
});

test('runDeterministicChecks scores Today order and draft constraints', () => {
  const orderChecks = runDeterministicChecks(
    { checks: { expectedOrder: ['Jonny Cohen', 'Harry Bicket', 'Michael Gandlmayr', 'Ken Huber'], maxStepWords: 25 } },
    {
      people: [
        { name: 'Jonny Cohen', step: 'Send follow-up so project stays warm.' },
        { name: 'Michael Gandlmayr', step: 'Offer coffee in SF.' },
      ],
    },
  );
  assert.equal(orderChecks.find(g => g.id === 'rank-1').pass, true);
  assert.equal(orderChecks.find(g => g.id === 'rank-2').pass, false);
  assert.equal(orderChecks.find(g => g.id === 'steps-under-25w').pass, true);

  const setChecks = runDeterministicChecks(
    { checks: { mustInclude: ['Jonny Cohen', 'Harry Bicket'], mustExclude: ['Orlando Jones'] } },
    { people: [{ name: 'Harry Bicket', step: 'Meet.' }, { name: 'Jonny Cohen', step: 'Write.' }] },
  );
  assert.equal(setChecks.find(g => g.id === 'includes-targets').pass, true);
  assert.equal(setChecks.find(g => g.id === 'excludes-closed').pass, true);

  const draftChecks = runDeterministicChecks(
    {
      checks: {
        allowedActions: ['write'],
        maxWords: 100,
        noEmDash: true,
        mustNotContain: [{ id: 'no-pass', pattern: '\\bpass\\b', target: 'body' }],
      },
    },
    { action: 'write', subject: 'Re: Passion', body: 'Dear Orlando — I will pass.' },
  );
  assert.equal(draftChecks.find(g => g.id === 'action').pass, true);
  assert.equal(draftChecks.find(g => g.id === 'no-banned-dash').pass, false);
  assert.equal(draftChecks.find(g => g.id === 'no-pass').pass, false);

  const replyDash = runDeterministicChecks(
    { checks: { noEmDash: true } },
    { action: 'write', subject: 'Re: Baritone soloist - Ben Kazez', body: 'Dear Michael,\n\nQuick note.\n\nBen' },
  );
  assert.equal(replyDash.find(g => g.id === 'no-banned-dash').pass, true);
});

test('renderOutputCard formats Today selection, outreach drafts, and grades', () => {
  const today = renderOutputCard({ people: [{ name: 'Harry Bicket', step: 'Ask to meet in London so you learn his 27/28 plans.' }] });
  assert.match(today, /Harry Bicket/);
  assert.match(today, /11w/);

  const draft = renderOutputCard(
    { plan: 'Help her look good.', coach_note: 'Short note.', action: 'write', subject: 'Next season', body: 'Dear Alex,\n\nQuick note.\n\nBen' },
    [{ id: 'no-banned-dash', kind: 'code', pass: true, reason: 'clean punctuation' }],
  );
  assert.match(draft, /Next season/);
  assert.match(draft, /Objective checks: 1\/1/);
});

test('renderHtml blinds variant labels and summarizes objective checks', () => {
  const results = [{
    case: { id: 'c1', skill: 'Cold', title: 'Test', summary: 'Sum', prompt: 'Brief' },
    a: { output: { plan: 'A', coach_note: 'A', action: 'write', subject: 'Hi', body: 'Hello A' }, costUsd: 0.05, durationMs: 1200, model: 'claude', grades: [{ id: 'k1', kind: 'code', pass: false, reason: 'missed' }] },
    b: { output: { plan: 'B', coach_note: 'B', action: 'write', subject: 'Hi', body: 'Hello B' }, costUsd: 0.04, durationMs: 1100, model: 'claude', grades: [{ id: 'k1', kind: 'code', pass: true, reason: 'ok' }] },
  }];
  assert.deepEqual(summarizeChecks(results, 'b'), { pass: 1, total: 1, pct: 100 });
  const html = renderHtml({
    suiteName: 'Maestro Bench',
    methodology: 'Blinded A/B.',
    seed: '1',
    promptA: { label: 'Baseline', chars: 1000, words: 180 },
    promptB: { label: 'Candidate', chars: 800, words: 140 },
    results,
  });
  assert.match(html, /Variant 1 \(blinded\)/);
  assert.match(html, /Objective checks/);
  assert.match(html, /1 \/ 1 \(100%\)/);
});

test('parseStructuredJson handles fenced JSON and falls back cleanly on invalid JSON', () => {
  assert.deepEqual(parseStructuredJson('```json\n{"action":"write"}\n```'), { action: 'write' });
  assert.deepEqual(parseStructuredJson('not json'), { _raw: 'not json' });
});

test('runOllama sends structured schema and reports $0 cost', async () => {
  let seenBody = null;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      seenBody = JSON.parse(raw);
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.end(
        JSON.stringify({ message: { content: '{"action":"write",' }, done: false }) + '\n' +
        JSON.stringify({ message: { content: '"body":"Hi"}' }, done: true, prompt_eval_count: 120, eval_count: 15, load_duration: 50_000_000 }) + '\n'
      );
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const res = await runOllama({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: { type: 'object' },
      model: 'gemma4:26b-mlx',
      baseUrl: `http://127.0.0.1:${port}`,
    });
    assert.equal(seenBody.model, 'gemma4:26b-mlx');
    assert.equal(seenBody.options.num_ctx, 32768);
    assert.deepEqual(seenBody.format, { type: 'object' });
    assert.deepEqual(res.output, { action: 'write', body: 'Hi' });
    assert.equal(res.costUsd, 0);
    assert.equal(res.inputTokens, 120);
    assert.equal(res.outputTokens, 15);
  } finally {
    server.close();
  }
});

test('runOllama falls back to prompt-instructed JSON on 501 (MLX models)', async () => {
  const bodies = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const body = JSON.parse(raw);
      bodies.push(body);
      if (body.format) {
        res.writeHead(501, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'structured output is unavailable' }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        message: { content: 'Here is the JSON:\n{"action":"skip","body":""}' },
        prompt_eval_count: 80,
        eval_count: 10,
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const { port } = server.address();
    const res = await runOllama({
      systemPrompt: 'sys',
      userPrompt: 'usr',
      schema: { type: 'object' },
      model: 'gemma4:26b-mlx',
      baseUrl: `http://127.0.0.1:${port}`,
    });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[1].format, undefined);
    assert.match(bodies[1].messages[0].content, /JSON schema/);
    assert.deepEqual(res.output, { action: 'skip', body: '' });
  } finally {
    server.close();
  }
});

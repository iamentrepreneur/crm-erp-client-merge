const API_BASE = 'https://test.ooobs.ru/api/v3';

function normalizePhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  let national;
  if (digits.length === 10) national = digits;
  else if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) national = digits.slice(1);
  else return null;
  return `+7${national}`;
}

function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

async function fetchAll(source, token) {
  const fetchPage = async page => {
    const response = await fetch(`${API_BASE}/${source}?page=${page}`, {
      headers: { 'X-Auth-Token': token, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`${source} page ${page}: HTTP ${response.status}`);
    return response.json();
  };
  const first = await fetchPage(1);
  const pages = await Promise.all(Array.from({ length: first.total_pages - 1 }, (_, i) => fetchPage(i + 2)));
  return [first, ...pages].flatMap(page => page.items ?? []);
}

function contactKeys(record) {
  return [
    ...record.phones.map(value => `p:${value}`),
    ...record.emails.map(value => `e:${value}`),
  ];
}

function findSharedContacts(records) {
  const allKeys = new Set(records.flatMap(contactKeys));
  const shared = new Set();

  // Count independent record groups for each candidate, ignoring that candidate itself.
  for (const candidate of allKeys) {
    const parent = records.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
    const firstByKey = new Map();
    records.forEach((record, i) => {
      for (const key of contactKeys(record)) {
        if (key === candidate) continue;
        if (firstByKey.has(key)) join(i, firstByKey.get(key));
        else firstByKey.set(key, i);
      }
    });
    const users = new Set();
    records.forEach((record, i) => { if (contactKeys(record).includes(candidate)) users.add(find(i)); });
    if (users.size >= 3) shared.add(candidate);
  }
  return shared;
}

function merge(crmItems, erpItems) {
  let recordsDropped = 0;
  const records = [];
  for (const item of crmItems) {
    if (String(item.status ?? '').toLowerCase() === 'spam') { recordsDropped++; continue; }
    const phones = [...new Set([normalizePhone(item.phone)].filter(Boolean))];
    const emails = [...new Set([normalizeEmail(item.email)].filter(Boolean))];
    if (!phones.length && !emails.length) { recordsDropped++; continue; }
    records.push({ source: 'crm', name: String(item.name ?? ''), phones, emails,
      amount: Number(item.amount) || 0, date: Date.parse(item.updated_at) || 0 });
  }
  for (const item of erpItems) {
    const phones = [...new Set((item.contacts?.phones ?? []).map(normalizePhone).filter(Boolean))];
    const emails = [...new Set((item.contacts?.emails ?? []).map(normalizeEmail).filter(Boolean))];
    if (!phones.length && !emails.length) { recordsDropped++; continue; }
    records.push({ source: 'erp', name: String(item.full_name ?? ''), phones, emails,
      amount: Number(item.balance) || 0, date: Date.parse(item.changed) || 0 });
  }

  const shared = findSharedContacts(records);
  const parent = records.map((_, i) => i);
  const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const firstByKey = new Map();
  records.forEach((record, i) => {
    for (const key of contactKeys(record)) {
      if (shared.has(key)) continue;
      if (firstByKey.has(key)) join(i, firstByKey.get(key));
      else firstByKey.set(key, i);
    }
  });

  const groups = new Map();
  records.forEach((record, i) => {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(record);
  });
  const clients = [...groups.values()].map(group => {
    const latest = [...group].sort((a, b) => b.date - a.date)[0];
    return {
      name: latest.name,
      phones: [...new Set(group.flatMap(r => r.phones.filter(v => !shared.has(`p:${v}`))))].sort(),
      emails: [...new Set(group.flatMap(r => r.emails.filter(v => !shared.has(`e:${v}`))))].sort(),
      amount: group.reduce((sum, record) => sum + record.amount, 0),
      sources: ['crm', 'erp'].filter(source => group.some(record => record.source === source)),
      _sort: latest.date,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'ru')).map(({ _sort, ...client }) => client);

  // The client's low-value rule applies after aggregation; duplicate counts remain pre-filter.
  const reportClients = clients.filter(client => client.amount >= 200);

  return {
    clients: reportClients,
    stats: {
      crm_fetched: crmItems.length,
      erp_fetched: erpItems.length,
      records_dropped: recordsDropped,
      duplicates_merged: records.length - groups.size,
      unique_clients: reportClients.length,
    },
  };
}

export async function handleRequest(request, token) {
  const url = new URL(request.url);
  if (url.pathname !== '/' && url.pathname !== '/api/clients') {
    return new Response('Not found', { status: 404 });
  }

  try {
    if (!token) throw new Error('Missing OOOBS_TASK_TOKEN');
    const [crm, erp] = await Promise.all([fetchAll('crm', token), fetchAll('erp', token)]);
    const body = JSON.stringify(merge(crm, erp));
    return new Response(new TextEncoder().encode(body), {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (error) {
    const body = JSON.stringify({
      error: 'Не удалось получить данные источников',
      detail: String(error.message ?? error),
    });
    return new Response(body, {
      status: 502,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      },
    });
  }
}

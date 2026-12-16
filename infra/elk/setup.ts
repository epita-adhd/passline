/**
 * Prepares Elasticsearch for our logs: how long they are kept, the type of each
 * field, and the users. Runs at every `docker compose up`, so each call can be repeated.
 */
/// <reference types="node" />
import { env } from 'node:process';

const {
  ELASTICSEARCH_URL,
  ELASTIC_PASSWORD,
  KIBANA_SYSTEM_PASSWORD,
  LOGSTASH_WRITER_PASSWORD,
  KIBANA_USER_PASSWORD,
} = env;

async function call(method: string, url: string, body?: object): Promise<void> {
  const response = await fetch(url, {
    method,
    headers: {
      authorization: `Basic ${btoa(`elastic:${ELASTIC_PASSWORD}`)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${url} answered ${response.status}: ${await response.text()}`);
  }
  console.log(`${method} ${url}: ok`);
}

// A new index every day, deleted 7 days after it is replaced
await call('PUT', `${ELASTICSEARCH_URL}/_ilm/policy/passline-logs`, {
  policy: {
    phases: {
      hot: { actions: { rollover: { max_age: '1d' } } },
      delete: { min_age: '7d', actions: { delete: {} } },
    },
  },
});

const keyword = { type: 'keyword' };
const searchableText = {
  type: 'text',
  fields: { keyword: { type: 'keyword', ignore_above: 1024 } },
};

// Without these types, Elasticsearch guesses from the first line it sees and rejects later ones
await call('PUT', `${ELASTICSEARCH_URL}/_index_template/passline-logs`, {
  index_patterns: ['logs-passline-*'],
  data_stream: {},
  priority: 500,
  template: {
    settings: {
      'index.lifecycle.name': 'passline-logs',
      'index.number_of_replicas': 0,
      'index.mapping.ignore_malformed': true,
    },
    mappings: {
      dynamic_templates: [
        {
          strings: {
            match_mapping_type: 'string',
            mapping: { type: 'keyword', ignore_above: 1024 },
          },
        },
      ],
      properties: {
        '@timestamp': { type: 'date', ignore_malformed: false },
        time: { type: 'date' },
        level: keyword,
        service: keyword,
        context: keyword,
        correlationId: keyword,
        causationId: keyword,
        tenantId: keyword,
        userId: keyword,
        method: keyword,
        route: keyword,
        path: keyword,
        status: { type: 'short' },
        durationMs: { type: 'float' },
        event: keyword,
        handler: keyword,
        msg: searchableText,
        err: {
          properties: { type: keyword, message: searchableText, stack: { type: 'text' } },
        },
      },
    },
  },
});

await call('PUT', `${ELASTICSEARCH_URL}/_security/role/logstash_writer`, {
  cluster: ['monitor'],
  indices: [{ names: ['logs-passline-*'], privileges: ['create_doc', 'auto_configure'] }],
});

await call('POST', `${ELASTICSEARCH_URL}/_security/user/kibana_system/_password`, {
  password: KIBANA_SYSTEM_PASSWORD,
});
await call('PUT', `${ELASTICSEARCH_URL}/_security/user/passline`, {
  password: KIBANA_USER_PASSWORD,
  roles: ['editor'],
});
// Last: nothing can be written before the template above exists
await call('PUT', `${ELASTICSEARCH_URL}/_security/user/logstash_writer`, {
  password: LOGSTASH_WRITER_PASSWORD,
  roles: ['logstash_writer'],
});

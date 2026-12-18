/**
 * Prepares Elasticsearch for our logs: how long they are kept, the field types,
 * and the role and users. Runs at every `docker compose up`, so each call can be repeated.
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

// On a rerun, Elasticsearch accepts a user without a password and keeps the old one
for (const name of ['KIBANA_SYSTEM_PASSWORD', 'LOGSTASH_WRITER_PASSWORD', 'KIBANA_USER_PASSWORD']) {
  if (!env[name]) throw new Error(`${name} is missing`);
}

async function elasticsearch(method: string, path: string, body: object): Promise<void> {
  const response = await fetch(`${ELASTICSEARCH_URL}${path}`, {
    method,
    headers: {
      authorization: `Basic ${btoa(`elastic:${ELASTIC_PASSWORD}`)}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${method} ${path} answered ${response.status}: ${await response.text()}`);
  }
  console.log(`${method} ${path}: ok`);
}

// A new index every day, deleted 7 days after it is replaced
await elasticsearch('PUT', '/_ilm/policy/passline-logs', {
  policy: {
    phases: {
      hot: { actions: { rollover: { max_age: '1d' } } },
      delete: { min_age: '7d', actions: { delete: {} } },
    },
  },
});

const keyword = { type: 'keyword', ignore_above: 1024 };
const searchableText = { type: 'text', fields: { keyword } };

// Without these types, Elasticsearch guesses from the first line it sees and rejects later ones
await elasticsearch('PUT', '/_index_template/passline-logs', {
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
            mapping: keyword,
          },
        },
      ],
      properties: {
        status: { type: 'short' },
        durationMs: { type: 'float' },
        msg: searchableText,
        err: {
          properties: { message: searchableText, stack: { type: 'text' } },
        },
      },
    },
  },
});

await elasticsearch('PUT', '/_security/role/logstash_writer', {
  cluster: ['monitor'],
  indices: [{ names: ['logs-passline-*'], privileges: ['create_doc', 'auto_configure'] }],
});

await elasticsearch('POST', '/_security/user/kibana_system/_password', {
  password: KIBANA_SYSTEM_PASSWORD,
});
await elasticsearch('PUT', '/_security/user/passline', {
  password: KIBANA_USER_PASSWORD,
  roles: ['editor'],
});
await elasticsearch('PUT', '/_security/user/logstash_writer', {
  password: LOGSTASH_WRITER_PASSWORD,
  roles: ['logstash_writer'],
});

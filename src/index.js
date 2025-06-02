/**
 * This type describes the options that your connector expects to recieve
 * This could include username + password, host + port, etc
 * @typedef {Object} ConnectorOptions
 * @property {string} SomeOption
 */

import { EvidenceType } from "@evidence-dev/db-commons";
import { createClient } from '@clickhouse/client';

/**
 * @see https://docs.evidence.dev/plugins/creating-a-plugin/datasources#options-specification
 * @see https://github.com/evidence-dev/evidence/blob/main/packages/postgres/index.cjs#L316
 */
export const options = {
  url: {
    title: "URL",
    description: "Clickhouse connection URL",
    type: "string",
    required: true
  },
  username: {
    title: "Username",
    type: "string",
    required: true,
  },
  password: {
    title: "Password",
    type: "string",
    secret: true,
    required: true,
  },
};

const clickhouseTypeToEvidenceType = function (dataType, defaultType = EvidenceType.STRING) {
  switch (dataType) {
    case 'Boolean':
      return EvidenceType.BOOLEAN;
    case 'UInt8':
    case 'UInt16':
    case 'UInt32':
    case 'UInt64':
    case 'Int8':
    case 'Int16':
    case 'Int32':
    case 'Int64':
    case 'Float32':
    case 'Float64':
    case 'Decimal':
      return EvidenceType.NUMBER;
    case 'Date':
    case 'Date32':
    case 'Date64':
    case 'DateTime':
    case 'DateTime32':
    case 'DateTime64':
      return EvidenceType.DATE;
    default:
      return defaultType;
  }
};

const parseResult = function (result, evidenceType) {
  switch (evidenceType) {
    case EvidenceType.DATE:
      return new Date(result);
    case EvidenceType.NUMBER:
      return Number(result);
    case EvidenceType.BOOLEAN:
      return parseBoolean(result);
    default:
      return result;
  }
};

/**
 * Implementing this function creates a "file-based" connector
 *
 * Each file in the source directory will be passed to this function, and it will return
 * either an array, or an async generator {@see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/async_function*}
 * that contains the query results
 *
 * @see https://docs.evidence.dev/plugins/creating-a-plugin/datasources#simple-interface-arrays
 * @type {import("@evidence-dev/db-commons").GetRunner<ConnectorOptions>}
 */
export const getRunner = (options) => {

  const client = createClient({
    url: options.url,
    username: options.username,
    password: options.password,
  });

  return async (queryText, _queryPath) => {
    try {
      const query = await client.query({
        query: queryText,
        format: 'JSON',
      });

      const result = await query.json();

      // Parse row values into an appropriate js type
      const parsedRows = result.data.map((row) => {
        const parsedRow = {};
        result.meta.forEach((col, _index) => {
          const value = row[col.name];
          const evidenceType = clickhouseTypeToEvidenceType(col.type);
          parsedRow[col.name] = parseResult(value, evidenceType);
        });
        return parsedRow;
      });

      // List the column types as Evidence types
      const columnTypes = result.meta.map((col) => ({
        name: col.name,
        evidenceType: clickhouseTypeToEvidenceType(col.type),
        typeFidelity: 'inferred'
      }));

      return {
        expectedRowCount: result.data.length,
        rows: parsedRows,
        columnTypes: columnTypes,
      };
    } catch (error) {
      console.error('Error executing query:', error);
      throw error;
    }
  };
};

/** @type {import("@evidence-dev/db-commons").ConnectionTester<ConnectorOptions>} */
export const testConnection = async (opts) => {
  const client = createClient({
    url: opts.url,
    username: opts.username,
    password: opts.password,
  });

  try {
    const result = await client.query({
      query: 'SELECT 1',
      format: 'JSON',
    });

    await result.json(); // Ensure the query is executed and result is fetched

    return true;
  } catch (error) {
    console.error('Error testing connection:', error);
    return false;
  }
};

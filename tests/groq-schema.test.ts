import { expect, it } from 'vitest';
import { zodResponseFormat } from 'openai/helpers/zod';
import { analysisSchema, questionSchema } from '../lib/brief';
import { flattenSchemaUnions } from '../lib/groq-schema';
it('preserves all branches and constraints while flattening nullable question unions for Groq', () => {
  const format = zodResponseFormat(analysisSchema, 'test');
  const schema = flattenSchemaUnions(format.json_schema.schema) as { properties: { findings: { items: { properties: { question: { anyOf: Array<{ type: string; properties?: { options: { minItems: number; maxItems: number } } }> } } } } } };
  const variants = schema.properties.findings.items.properties.question.anyOf;
  expect(variants.map(v => v.type)).toEqual(['object', 'object', 'null']);
  expect(variants[0].properties?.options).toMatchObject({ minItems: 2, maxItems: 2 });
  expect(variants[1].properties?.options).toMatchObject({ minItems: 0, maxItems: 0 });
  expect(questionSchema.safeParse({ kind: 'direct', scenario: 'Which condition triggers the next step?', options: ['Invented policy'] }).success).toBe(false);
  expect(questionSchema.safeParse({ kind: 'direct', scenario: 'Which condition triggers the next step?', options: [] }).success).toBe(true);
});

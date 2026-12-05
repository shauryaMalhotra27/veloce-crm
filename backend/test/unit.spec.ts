import { escapeCsvCell } from '../src/common/utils/response.util';
import { computeWeightedAmountCents } from '../src/modules/deals/deals.service';
import {
  extractTemplateVariables,
  renderTemplateString,
  textToSafeHtml,
} from '../src/modules/emails/emails.module';
import {
  estimateCostUsdMicros,
  LeadScoreOutputSchema,
  stripUnverifiedEvidenceIds,
} from '../src/modules/ai/ai.module';

describe('VeloceCRM Domain Unit Tests', () => {
  it('computes weighted forecast cents accurately without floating-point drift', () => {
    expect(computeWeightedAmountCents(4800000, 65)).toBe(3120000);
    expect(computeWeightedAmountCents(1999, 33)).toBe(660);
    expect(computeWeightedAmountCents(500000, 0)).toBe(0);
  });

  it('neutralizes CSV formula injection prefixes', () => {
    expect(escapeCsvCell('=CMD("calc")')).toBe('\'=CMD("calc")');
    expect(escapeCsvCell('+1-555-0100')).toBe('\'+1-555-0100');
    expect(escapeCsvCell('-100')).toBe('\'-100');
    expect(escapeCsvCell('@SUM(A1:A5)')).toBe('\'@SUM(A1:A5)');
    expect(escapeCsvCell('Normal Corp')).toBe('Normal Corp');
  });

  it('extracts, renders, and HTML-escapes email templates safely', () => {
    const vars = extractTemplateVariables('Hi {{first_name}}, welcome to {{company_name}}!');
    expect(vars).toEqual(['first_name', 'company_name']);

    const rendered = renderTemplateString('Hi {{first_name}} at {{company_name}}', {
      first_name: 'Maya',
      company_name: 'Kestrel',
    });
    expect(rendered).toBe('Hi Maya at Kestrel');

    const html = textToSafeHtml('Hello <script>alert(1)</script>\n\nLine 2');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('strips unverified AI evidence IDs to prevent citation hallucination', () => {
    const validIds = new Set(['act-1', 'act-2']);
    const result = stripUnverifiedEvidenceIds(['act-1', 'hallucinated-999'], validIds);
    expect(result.verifiedIds).toEqual(['act-1']);
    expect(result.hadUnverified).toBe(true);
  });

  it('validates AI LeadScore bounds and calculates FinOps micro-cost', () => {
    const bad = LeadScoreOutputSchema.safeParse({
      score: 140,
      tier: 'HOT',
      positiveSignals: ['Good'],
      riskFactors: [],
      recommendedNextStep: 'Call today',
      confidence: 'HIGH',
      evidenceRefs: [],
    });
    expect(bad.success).toBe(false);

    const micros = estimateCostUsdMicros('gemini-3.5-flash-lite', 1000, 500);
    expect(micros).toBe(300);
  });
});

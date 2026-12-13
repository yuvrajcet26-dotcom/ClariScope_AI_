import { describe, expect, it } from 'vitest';
import { buildColoredReportHtml } from '../../utils/reportExporter';
import { createZipBlob, ensureBatchFilesInBundle } from '../../utils/zipBuilder';
import { defaultAnalyzer } from '../analyzer';
import { buildDeliverablesChecklist, buildFullProjectBrief } from '../briefBuilder';
import { generateDiscoveryQueue, synthesizeWithClarifications } from '../discovery';

describe('Domain Intelligence & In-Place Three-Color Card Resolution', () => {
  it('generates distinct domain-specific missing requirements & questions for Medical vs Engineering apps', () => {
    const medical = defaultAnalyzer.analyze(
      'Build a medical clinic web portal for patients and doctors.',
    );
    const engineering = defaultAnalyzer.analyze(
      'Build a mechanical engineering manufacturing workflow web portal.',
    );
    const engineeringWithCad = defaultAnalyzer.analyze(
      'Build a mechanical engineering CAD simulation and IoT telemetry web portal.',
    );

    expect(medical.domain).toBe('medical');
    expect(engineering.domain).toBe('engineering');

    const medIds = medical.items.map((i) => i.id);
    const engIds = engineering.items.map((i) => i.id);

    expect(medIds).toContain('missing-domain-medical-workflow');
    expect(medIds).toContain('missing-domain-medical-privacy');
    expect(engIds).toContain('missing-domain-eng-specs');
    expect(engIds).toContain('missing-domain-eng-review');
    expect(engineeringWithCad.items.map((i) => i.id)).not.toContain('missing-domain-eng-specs');

    // Medical must NOT get engineering items and vice versa
    expect(medIds).not.toContain('missing-domain-eng-specs');
    expect(engIds).not.toContain('missing-domain-medical-privacy');

    // Shared baseline decisions (e.g. deadline/budget) still match across both when omitted
    expect(medIds).toContain('missing-deadline');
    expect(engIds).toContain('missing-deadline');

    const medQueue = generateDiscoveryQueue(medical, []);
    const engQueue = generateDiscoveryQueue(engineering, []);
    expect(medQueue.some((q) => q.id === 'dq-domain-med-workflow')).toBe(true);
    expect(engQueue.some((q) => q.id === 'dq-domain-eng-specs')).toBe(true);
  });

  it('infers domain from URL context when analyzing an application URL', () => {
    const res = defaultAnalyzer.analyze('Improve my existing website design', {
      urlContext: 'cityhospital.org · City Hospital & Cardiology Clinic · Book Doctor Visit',
    });
    expect(res.domain).toBe('medical');
    expect(res.items.some((i) => i.id === 'missing-domain-medical-workflow')).toBe(true);
  });

  it('supports in-place card clarification and updating confirmed Green boxes without breaking Quote Lock', () => {
    const base = defaultAnalyzer.analyze('Build a medical app quickly.');
    const confirmedOrig = base.items.find((i) => i.status === 'confirmed')!;
    const unclearItem = base.items.find((i) => i.quote === 'quickly')!;

    const synced = synthesizeWithClarifications(base, [], undefined, '', [
      {
        itemId: confirmedOrig.id,
        category: confirmedOrig.category ?? 'deliverables',
        mode: 'add_detail',
        text: 'Must include Android tablet view for nurses',
      },
      {
        itemId: unclearItem.id,
        category: 'timeline',
        mode: 'clarify',
        text: 'Launch by 15 January 2027',
      },
    ]);

    // Original confirmed item preserved intact
    expect(synced.items.some((i) => i.id === confirmedOrig.id && i.quote === confirmedOrig.quote)).toBe(true);
    // Added nuance inside Green card became its own verified Client Reply requirement
    expect(
      synced.items.some(
        (i) =>
          i.status === 'confirmed' &&
          i.source === 'client_reply' &&
          i.quote === 'Must include Android tablet view for nurses',
      ),
    ).toBe(true);
    // Unclear Amber item was resolved cleanly to Confirmed
    expect(synced.items.some((i) => i.id === unclearItem.id)).toBe(false);
    expect(
      synced.items.some((i) => i.status === 'confirmed' && i.quote === 'Launch by 15 January 2027'),
    ).toBe(true);
  });

  it('generates standard colored PDF/Word HTML with headings and valid ZIP deploy-ready archives', () => {
    const res = defaultAnalyzer.analyze('Build a clinic appointment portal for patients and doctors.');
    const brief = buildFullProjectBrief(res.items, res.projectType);
    const checklist = buildDeliverablesChecklist(res.items);

    const wordHtml = buildColoredReportHtml(res, brief, checklist, true);
    expect(wordHtml).toContain('xmlns:w="urn:schemas-microsoft-com:office:word"');
    expect(wordHtml).toContain('3. Quote-Locked Requirements Breakdown');
    expect(wordHtml).toContain('4. Complete 13-Section Project Specification');

    const bundled = ensureBatchFilesInBundle([{ path: 'vercel.json', content: '{"version":2}' }], 'clinic-app');
    const paths = bundled.map((f) => f.path);
    expect(paths).toContain('localhost.bat');
    expect(paths).toContain('start-local.bat');
    expect(paths).toContain('push-to-github.bat');
    expect(paths).toContain('deploy-to-vercel.bat');
    expect(bundled.find((f) => f.path === 'localhost.bat')?.content).toContain('\r\n');
    expect(bundled.find((f) => f.path === 'push-to-github.bat')?.content).toContain('\r\n');

    const zip = createZipBlob([{ path: 'vercel.json', content: '{"version":2}' }], 'clinic-app');
    expect(zip.size).toBeGreaterThan(80);
  });
});

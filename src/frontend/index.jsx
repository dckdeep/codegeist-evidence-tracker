import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Stack,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const APPEARANCE = { Pass: 'success', Partial: 'moved', Gap: 'removed' };

const head = {
  cells: [
    { key: 'id', content: 'Control', isSortable: true },
    { key: 'name', content: 'Name' },
    { key: 'status', content: 'Status', isSortable: true },
    { key: 'mapping', content: 'SOC 2 / ISO 27001' },
    { key: 'summary', content: 'What we found' },
    { key: 'evidence', content: 'Evidence' },
  ],
};

function evidenceLinks(result) {
  if (!result.evidence.length) return <Text>None found</Text>;
  return (
    <Stack space="space.050">
      {result.evidence.slice(0, 3).map((e) => (
        <Text key={`${e.source}-${e.key}`}>
          {e.url
            ? <Link href={e.url} openNewTab>{e.source === 'jira' ? e.key : e.title}</Link>
            : (e.source === 'jira' ? e.key : e.title)}
        </Text>
      ))}
      {result.evidence.length > 3 ? <Text>and {result.evidence.length - 3} more</Text> : null}
    </Stack>
  );
}

function rowsFor(results) {
  return results.map((r) => ({
    key: r.id,
    cells: [
      { key: r.id, content: r.id },
      { key: r.name, content: r.name },
      { key: r.status, content: <Lozenge appearance={APPEARANCE[r.status]} isBold>{r.status}</Lozenge> },
      { key: 'mapping', content: `${r.soc2.join(', ')} / ${r.iso27001.join(', ')}` },
      { key: 'summary', content: r.summary },
      { key: 'evidence', content: evidenceLinks(r) },
    ],
  }));
}

const App = () => {
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    const res = await invoke('getStatus');
    if (res && res.error) setError(res.error);
    else setReport(res);
    setLoading(false);
  };

  const publish = async () => {
    setPublishing(true);
    setPublished(null);
    const res = await invoke('publishEvidencePage');
    if (res && res.error) setError(res.error);
    else setPublished(res);
    setPublishing(false);
  };

  useEffect(() => { load(); }, []);

  return (
    <Stack space="space.200">
      <Heading size="large">Audit readiness</Heading>
      {report ? (
        <Text>
          Checked {report.today} against Jira project {report.jiraProject} and Confluence space {report.confluenceSpace}:{' '}
          {report.counts.Pass} passing, {report.counts.Partial} partial, {report.counts.Gap} with gaps.
          {report.scopeNote ? ` ${report.scopeNote}` : ''}
        </Text>
      ) : null}
      {error ? (
        <SectionMessage appearance="error" title="The check could not finish">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {published ? (
        <SectionMessage appearance="success" title={published.message}>
          {published.page && published.page.url
            ? <Text><Link href={published.page.url} openNewTab>Open the evidence index</Link></Text>
            : null}
        </SectionMessage>
      ) : null}
      <Inline space="space.100">
        <Button onClick={load} isDisabled={loading}>Run the check again</Button>
        <Button appearance="primary" onClick={publish} isDisabled={publishing || loading}>
          {publishing ? 'Publishing…' : 'Update the evidence index page'}
        </Button>
      </Inline>
      <DynamicTable
        head={head}
        rows={report ? rowsFor(report.results) : []}
        isLoading={loading}
        emptyView="No controls to show"
      />
      <Text>
        SOC 2 and ISO 27001 references are common mapping points, not an audit opinion.
      </Text>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

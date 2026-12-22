import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';

const APPEARANCE = { Pass: 'success', Partial: 'moved', Gap: 'removed' };
const SAMPLE = { useSampleData: true };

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

/** Call the app's backend. Every problem comes back as { error }, never as an exception. */
async function call(name, payload) {
  try {
    return (await invoke(name, payload)) || { error: 'The app did not answer. Please try again.' };
  } catch (err) {
    return {
      error: `The app could not finish: ${(err && err.message) || 'unknown error'}. `
        + 'If Atlassian asks you to allow access, accept it and try again.',
    };
  }
}

/** A dropdown of what the person can open, or a text box when the list can't be read. */
const KeyField = ({ id, label, options, value, onChange, isLoading }) => {
  const choices = options.map((o) => ({ label: `${o.name} (${o.key})`, value: o.key }));
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}</Label>
      {isLoading || choices.length ? (
        <Select
          inputId={id}
          options={choices}
          value={choices.find((c) => c.value === value) || null}
          onChange={(c) => onChange(c ? c.value : '')}
          isLoading={isLoading}
          isSearchable
          placeholder="Choose or type to search"
        />
      ) : (
        <Textfield
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Type the key, such as SEC"
        />
      )}
    </Stack>
  );
};

/** Pick a project and space to check, or (forSample) only a space for the sample page. */
const Picker = ({ forSample, target, onSubmit, onCancel, isBusy }) => {
  const [choices, setChoices] = useState(null);
  const [error, setError] = useState(null);
  const [project, setProject] = useState(target.jiraProject || '');
  const [space, setSpace] = useState(target.confluenceSpace || '');

  useEffect(() => {
    call('getChoices').then((res) => {
      if (res.error) setError(res.error);
      setChoices({ projects: res.projects || [], spaces: res.spaces || [] });
    });
  }, []);

  const isLoading = !choices;
  const { projects, spaces } = choices || { projects: [], spaces: [] };
  const ready = Boolean(space.trim()) && (forSample || Boolean(project.trim()));

  return (
    <Stack space="space.150">
      <Heading size="small">
        {forSample ? 'Where should the sample page go?' : 'Which project and space hold your evidence?'}
      </Heading>
      {error ? (
        <SectionMessage appearance="warning" title="The lists could not be loaded, so type the keys instead">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {forSample ? null : (
        <KeyField
          id="project"
          label="Jira project (access reviews, changes, incidents)"
          options={projects}
          value={project}
          onChange={setProject}
          isLoading={isLoading}
        />
      )}
      <KeyField
        id="space"
        label={forSample ? 'Confluence space' : 'Confluence space (policies, postmortems, records)'}
        options={spaces}
        value={space}
        onChange={setSpace}
        isLoading={isLoading}
      />
      <Inline space="space.100">
        <Button
          appearance="primary"
          isDisabled={!ready || isBusy}
          onClick={() => onSubmit({ jiraProject: project.trim(), confluenceSpace: space.trim() })}
        >
          {forSample ? 'Create the sample page' : 'Check this project'}
        </Button>
        <Button onClick={onCancel} isDisabled={isBusy}>Cancel</Button>
      </Inline>
    </Stack>
  );
};

const App = () => {
  // What is being checked: {} for the defaults, a chosen project and space, or the sample.
  const [target, setTarget] = useState({});
  const [report, setReport] = useState(null);
  const [problem, setProblem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState(null);
  const [picker, setPicker] = useState(null); // null, 'check' or 'sample-page'

  const load = async (next) => {
    setTarget(next);
    setPicker(null);
    setProblem(null);
    setPublished(null);
    setReport(null);
    setLoading(true);
    const res = await call('getStatus', next);
    if (res.error) setProblem(res);
    else setReport(res);
    setLoading(false);
  };

  const publish = async (payload) => {
    setPicker(null);
    setProblem(null);
    setPublished(null);
    setPublishing(true);
    const res = await call('publishEvidencePage', payload);
    if (res.error) setProblem(res);
    else setPublished(res);
    setPublishing(false);
  };

  useEffect(() => { load({}); }, []);

  const busy = loading || publishing;
  const isSample = Boolean(report && report.sampleData);
  const isFirstRun = Boolean(problem && problem.setupNeeded && !report);

  const chooseButton = (
    <Button onClick={() => setPicker('check')} isDisabled={busy}>
      {isSample ? 'Check my own project' : 'Choose project and space'}
    </Button>
  );

  return (
    <Stack space="space.200">
      <Heading size="large">Audit readiness</Heading>

      {report ? (
        <Text>
          Checked {report.today} against{' '}
          {isSample ? 'the sample data' : `Jira project ${report.jiraProject} and Confluence space ${report.confluenceSpace}`}:{' '}
          {report.counts.Pass} passing, {report.counts.Partial} partial, {report.counts.Gap} with gaps.
        </Text>
      ) : null}
      {isSample ? (
        <SectionMessage appearance="information" title="You are looking at sample data">
          <Text>{report.note}</Text>
        </SectionMessage>
      ) : null}
      {report && !isSample && report.note ? <Text>{report.note}</Text> : null}
      {report && report.nothingLabelled ? (
        <SectionMessage appearance="warning" title="No labelled evidence yet">
          <Text>{report.nothingLabelled}</Text>
        </SectionMessage>
      ) : null}

      {isFirstRun ? (
        <SectionMessage appearance="information" title="Welcome! See it work with sample data, or check your own project">
          <Text>
            This app checks 10 SOC 2 and ISO 27001 controls against your Jira tickets and Confluence pages, and shows
            which ones have evidence and which have gaps.
          </Text>
          <Text>{problem.error}</Text>
        </SectionMessage>
      ) : null}
      {problem && !isFirstRun ? (
        <SectionMessage appearance="error" title="That did not work">
          <Text>{problem.error}</Text>
        </SectionMessage>
      ) : null}

      {published ? (
        <SectionMessage appearance="success" title={published.message}>
          {published.page && published.page.url
            ? <Text><Link href={published.page.url} openNewTab>Open the evidence index</Link></Text>
            : null}
        </SectionMessage>
      ) : null}

      {picker ? (
        <Picker
          key={picker}
          forSample={picker === 'sample-page'}
          target={target}
          isBusy={busy}
          onCancel={() => setPicker(null)}
          onSubmit={(chosen) => (picker === 'sample-page'
            ? publish({ ...SAMPLE, confluenceSpace: chosen.confluenceSpace })
            : load(chosen))}
        />
      ) : null}

      {!picker && report ? (
        <Inline space="space.100" shouldWrap>
          <Button
            appearance="primary"
            onClick={() => (isSample ? setPicker('sample-page') : publish(target))}
            isDisabled={busy}
          >
            {publishing ? 'Publishing…' : isSample ? 'Create a sample evidence page' : 'Update the evidence index page'}
          </Button>
          <Button onClick={() => load(target)} isDisabled={busy}>Run the check again</Button>
          {chooseButton}
          {isSample ? null : <Button onClick={() => load(SAMPLE)} isDisabled={busy}>See sample data</Button>}
        </Inline>
      ) : null}
      {!picker && !report && !loading ? (
        <Inline space="space.100" shouldWrap>
          <Button appearance="primary" onClick={() => load(SAMPLE)}>Try with sample data</Button>
          {chooseButton}
          <Button onClick={() => load(target)}>Try again</Button>
        </Inline>
      ) : null}

      {report || loading ? (
        <DynamicTable
          head={head}
          rows={report ? rowsFor(report.results) : []}
          isLoading={loading}
          emptyView="No controls to show"
        />
      ) : null}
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

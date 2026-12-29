// WebMCP: lets an AI agent in the browser read the same data the page renders.
// https://webmachinelearning.github.io/webmcp/
import projects from './data/recent_projects.json';
import jobs from './data/work_experience.json';
import apps from './data/apps.json';

const inputSchema = { type: 'object', properties: {} };
const listOf = (key) => ({
  type: 'object',
  properties: { [key]: { type: 'array', items: { type: 'object' } } },
  required: [key],
});

const tools = [
  {
    name: 'get-projects',
    description: "List Tanvir Ibn Mizan's projects with a description, the tools used and the GitHub link.",
    outputSchema: listOf('projects'),
    execute: async () => ({
      projects: projects.map(({ title, description, tools, githubUrl }) => ({ title, description, tools, githubUrl })),
    }),
  },
  {
    name: 'get-work-experience',
    description: "List Tanvir Ibn Mizan's jobs with company, role, dates and main work.",
    outputSchema: listOf('jobs'),
    execute: async () => ({
      jobs: jobs.map(({ company, designation, timeFrame, objective }) => ({
        company,
        designation,
        timeFrame,
        // Same {appKey} placeholders WorkExperience.jsx turns into links.
        objective: objective.replace(/\{(\w+)\}/g, (_, key) => apps[key].name),
      })),
    }),
  },
];

// No-op in browsers without WebMCP, and never lets a failure reach the page.
export async function registerWebMcpTools() {
  const { toolManager } = window;
  const { modelContext } = document; // what Chrome ships until toolManager lands
  try {
    for (const { name, description, outputSchema, execute } of tools) {
      if (toolManager) {
        await toolManager.registerTool({
          name,
          execute,
          naturalLanguageProperties: { description, inputSchema, outputSchema },
        });
      } else {
        await modelContext?.registerTool({ name, description, inputSchema, execute });
      }
    }
  } catch (e) {
    console.warn('WebMCP registration failed', e);
  }
}

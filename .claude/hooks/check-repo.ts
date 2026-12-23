/**
 * Stop hook that sends an agent back to work while the checks of the project fail.
 *
 * Declare it in the agent's frontmatter. Each argument after the script is a command. Commands run
 * in order, without a shell, and the agent is shown the output of those that fail. Claude Code lets
 * it finish after sending it back eight times in a row.
 *
 * ```yaml
 * hooks:
 *   Stop:
 *     - hooks:
 *         - type: command
 *           command: node
 *           args:
 *             - ${CLAUDE_PROJECT_DIR}/.claude/hooks/check-repo.ts
 *             - bun run format:check src
 *             - bun run lint src
 *             - bun run typecheck src
 *             - bun run test
 * ```
 */
import { spawnSync } from 'node:child_process';
import { text } from 'node:stream/consumers';

/**
 * Fields of the Stop input that the hook reads.
 */
type HookInput = {
  /**
   * Directory the agent is working in.
   */
  readonly cwd: string;
};

const commands = process.argv.slice(2);

const { cwd }: HookInput = JSON.parse(await text(process.stdin));

const failures = commands.flatMap((command) => {
  const [name = '', ...args] = command.split(' ');

  const { error, status, stderr, stdout } = spawnSync(name, args, { cwd, encoding: 'utf8' });

  return status === 0 ? [] : [`"${command}" failed:\n${error?.message ?? `${stdout}${stderr}`}`];
});

// Blocks with JSON because Claude Code ignores exit code 2 when stderr contains "No such file".
if (failures.length > 0) {
  process.stdout.write(JSON.stringify({ decision: 'block', reason: failures.join('\n\n') }));
}

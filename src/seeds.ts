/** Shown on first run only; deleting one is permanent. */
export const SEEDS: readonly { title: string; text: string }[] = [
  {
    title: 'Break down a task',
    text: 'Break this task down before writing any code.\n\nTask: \n\n1. Restate what is needed and why.\n2. Find the code it touches (path:line).\n3. List the risks and open questions.\n4. Propose a plan. Do not change code until I confirm.'
  },
  {
    title: 'Review changes',
    text: 'Review the changes on this branch. Look for bugs in logic, security and concurrency, and for gaps in tests.\nFor each finding give the file and line, how it breaks, and the severity. Skip style comments. Do not fix anything.'
  },
  {
    title: 'Find the root cause',
    text: 'Find the root cause, do not patch the symptom.\n\nWhat happens: \nWhat I expected: \n\nReproduce it first, then prove the cause from code or logs, and only then propose a fix.'
  },
  {
    title: 'Check before handing over',
    text: 'Check the result before handing it over: run the tests, linter and type check for the affected code and show the output. List separately anything you could not verify.'
  }
]

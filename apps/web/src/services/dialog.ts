import { shallowRef } from 'vue';

interface Question {
  title: string
  message: string
  action: string
  destructive?: boolean
  initial?: string
  validate?: (input: string) => string
}

export const activeQuestion = shallowRef<Question>();
let resolveQuestion: ((answer: string | null) => void) | undefined;

function ask(question: Question): Promise<string | null> {
  // Never queue duplicate actions behind an existing confirmation.
  if (resolveQuestion)
    return Promise.resolve(null);
  return new Promise((resolve) => {
    resolveQuestion = resolve;
    activeQuestion.value = question;
  });
}
export function answer(value: string | null = null) {
  const resolve = resolveQuestion;
  resolveQuestion = undefined;
  activeQuestion.value = undefined;
  resolve?.(value);
}

export async function confirm(
  message: string,
  title: string,
  action: string,
  destructive = false,
): Promise<boolean> {
  return (await ask({ title, message, action, destructive })) !== null;
}
export function prompt(title: string, initial: string, validate: (input: string) => string) {
  return ask({ title, message: '模板名称', action: '创建模板', initial, validate });
}

import type { z } from "zod";
import type { quizItem } from "../components/contracts";
import type { Node } from "./document";

export type QuizQuestion = z.output<typeof quizItem>;
export type QuizResult = {
  score: number;
  total: number;
  results: { prompt: string; selected: string; correct: string; isCorrect: boolean; explanation?: string }[];
};
export type QuizAttempt = QuizResult & { componentId: string; id: string; submittedAt: string };

export function usesQuizAttempts(grading: unknown): grading is "question" | "submit" {
  return grading === "question" || grading === "submit";
}

export function gradeChoice(item: QuizQuestion, selected: number): QuizResult["results"][number] | undefined {
  if (item.kind !== "multipleChoice" || !Number.isInteger(selected) || !Object.hasOwn(item.question.options, selected)) return;
  const { options, answer, prompt, explanation } = item.question;
  return { prompt, selected: options[selected], correct: options[answer], isCorrect: selected === answer,
    ...(explanation === undefined ? {} : { explanation }) };
}

export function gradeChoices(questions: QuizQuestion[], answers: number[]): QuizResult | undefined {
  if (questions.length !== answers.length) return;
  const results: QuizResult["results"] = [];
  for (const [index, item] of questions.entries()) {
    const result = gradeChoice(item, answers[index]);
    if (!result) return;
    results.push(result);
  }
  return { score: results.filter((result) => result.isCorrect).length, total: results.length, results };
}

export function findSubmissionQuiz(node: Node, componentId: string): Node | undefined {
  if (node.type === "quiz" && node.id === componentId && usesQuizAttempts(node.props?.grading)) return node;
  for (const child of node.children ?? []) {
    const quiz = findSubmissionQuiz(child, componentId);
    if (quiz) return quiz;
  }
}

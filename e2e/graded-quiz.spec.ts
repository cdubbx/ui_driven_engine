import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { QuizQuestion } from "../src/engine/quiz";

const fixtureQuestions = Array.from({ length: 7 }, (_, index) => ({
  kind: "multipleChoice" as const,
  question: { prompt: `Question ${index + 1}`, options: [`Right ${index}`, `Wrong ${index}`],
    answer: 0, explanation: `Reason ${index + 1}` },
}));
const fixture = {
  version: 1, metadata: { id: "graded_quiz", title: "Graded quiz test" },
  root: { type: "quiz", id: "graded-quiz", props: { grading: "submit", questions: fixtureQuestions } },
};

function testDocument(grading: "question" | "submit") {
  const document = process.env.QUIZ_TEST_SOURCE
    ? JSON.parse(readFileSync(process.env.QUIZ_TEST_SOURCE, "utf8"))
    : structuredClone(fixture);
  const node = document.root.type === "quiz" ? document.root : document.root.children.find((child: { type: string }) => child.type === "quiz");
  node.props.grading = grading;
  const questions: QuizQuestion[] = node.props.questions;
  return { document, questions: questions.filter((question) => question.kind === "multipleChoice") };
}

async function openTestQuiz(page: Page, baseURL: string, grading: "question" | "submit") {
  const headers = { Origin: new URL(baseURL).origin };
  const account = await page.request.post("/api/workspace/register", { headers, data: {
    email: `${randomUUID()}@example.test`, displayName: "Quiz tester", password: "a-disposable-quiz-test-password",
  } });
  expect(account.status()).toBe(200);
  const { document, questions } = testDocument(grading);
  expect(questions).toHaveLength(7);
  const created = await page.request.post("/api/workspace/create-lesson", { headers, data: {
    title: document.metadata.title, source: JSON.stringify(document),
  } });
  expect(created.status()).toBe(200);
  const { id } = await created.json();
  await page.goto(`/workspace?lesson=${id}`);
  return questions;
}

test("grades all seven answers, reloads submitted history, resets drafts and retries independently", async ({ page, baseURL }) => {
  const questions = await openTestQuiz(page, baseURL!, "submit");
  const quiz = page.getByRole("region", { name: "Graded quiz" });
  const grade = quiz.getByRole("button", { name: "Grade quiz", exact: true });
  const first = quiz.getByRole("group", { name: questions[0].question.prompt, exact: true });
  await expect(grade).toBeVisible();
  await expect(grade).toBeDisabled();
  await expect(quiz.getByText("7 questions remain")).toBeVisible();
  await expect(quiz.getByRole("radio")).toHaveCount(questions.reduce((sum, item) => sum + item.question.options.length, 0));
  await first.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await expect(first.getByRole("radio").nth(1)).toBeChecked();
  await expect(first.getByRole("radio").first()).not.toBeChecked();
  await expect(quiz.getByText("6 questions remain")).toBeVisible();
  await quiz.getByRole("button", { name: "Reset answers" }).click();
  await expect(first.getByRole("radio").nth(1)).not.toBeChecked();
  await expect(quiz.getByText("7 questions remain")).toBeVisible();

  async function choose(missFirst = false) {
    for (const [index, { question }] of questions.entries()) {
      const selection = index === 0 && missFirst ? (question.answer + 1) % question.options.length : question.answer;
      await quiz.getByRole("group", { name: question.prompt, exact: true }).getByRole("radio").nth(selection).check();
    }
  }
  await choose();
  await expect(grade).toBeEnabled();
  await grade.click();
  await expect(quiz.getByText("Score: 7/7 (100%)")).toBeVisible();
  await page.reload();
  await expect(quiz.getByText("Score: 7/7 (100%)")).toBeVisible();
  await quiz.getByRole("button", { name: "Start new attempt" }).click();
  await expect(grade).toBeDisabled();
  await expect(quiz.getByText("7 questions remain")).toBeVisible();
  await expect(quiz.getByText("Attempt 1 · 7/7 (100%)")).toBeVisible();
  await expect(page.getByText("Progress saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(quiz.getByText("7 questions remain")).toBeVisible();
  await choose(true);
  await grade.click();
  await expect(quiz.getByText("Score: 6/7 (86%)")).toBeVisible();
  const feedback = quiz.locator("form .quiz-feedback li").first();
  const firstQuestion = questions[0].question;
  await expect(feedback.getByText("Incorrect", { exact: true })).toBeVisible();
  await expect(feedback.getByText(firstQuestion.options[(firstQuestion.answer + 1) % firstQuestion.options.length], { exact: true })).toBeVisible();
  await expect(feedback.getByText(firstQuestion.options[firstQuestion.answer], { exact: true })).toBeVisible();
  await expect(feedback.getByText(firstQuestion.explanation!)).toBeVisible();
  await page.reload();
  await expect(quiz.getByText("Score: 6/7 (86%)")).toBeVisible();
  await expect(quiz.getByText("Attempt 1 · 7/7 (100%)")).toBeVisible();
  await expect(quiz.getByText("Attempt 2 · 6/7 (86%)")).toBeVisible();
});

test("checks and autosaves each answer, then archives a completed attempt", async ({ page, baseURL }) => {
  const questions = await openTestQuiz(page, baseURL!, "question");
  const quiz = page.getByRole("region", { name: "Graded quiz" });
  const firstQuestion = questions[0].question;
  const first = quiz.getByRole("group", { name: firstQuestion.prompt, exact: true });
  const more = (index: number) => quiz.getByRole("group", { name: questions[index].question.prompt, exact: true });
  await expect(quiz.getByText("0 of 7 checked")).toBeVisible();
  await expect(first.getByRole("button", { name: "Check answer" })).toBeDisabled();
  const wrong = (firstQuestion.answer + 1) % firstQuestion.options.length;
  await first.getByRole("radio").nth(wrong).check();
  await expect(first.getByText("Incorrect", { exact: true })).toHaveCount(0);
  await first.getByRole("button", { name: "Check answer" }).click();
  await expect(first.getByText("Incorrect", { exact: true })).toBeVisible();
  await expect(first.getByText(firstQuestion.explanation!)).toBeVisible();
  await expect(page.getByText("Progress saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(quiz.getByText("1 of 7 checked")).toBeVisible();
  await expect(first.getByText("Incorrect", { exact: true })).toBeVisible();
  await expect(first.getByRole("radio").nth(wrong)).toBeChecked();

  for (let index = 1; index < questions.length; index++) {
    const field = more(index);
    await field.getByRole("radio").nth(questions[index].question.answer).check();
    await field.getByRole("button", { name: "Check answer" }).click();
  }
  await expect(quiz.getByText("Score: 6/7 (86%)")).toBeVisible();
  await quiz.getByRole("button", { name: "Start new attempt" }).click();
  await expect(quiz.getByText("0 of 7 checked")).toBeVisible();
  await first.getByRole("radio").nth(firstQuestion.answer).check();
  await first.getByRole("button", { name: "Check answer" }).click();
  await quiz.getByRole("button", { name: "Reset answers" }).click();
  await expect(page.getByText("Progress saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(quiz.getByText("0 of 7 checked")).toBeVisible();
  await expect(quiz.getByText("Attempt 1 · 6/7 (86%)")).toBeVisible();
});

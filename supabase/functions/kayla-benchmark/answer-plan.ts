// How live chat (ai-chat) decides to answer a question, mirrored here so the
// scoreboard grades the same Kayla customers actually talk to.
import { wantsPremium } from "../_shared/kayla-deep.ts";
import { DEFAULT_MODELS, type KaylaModels } from "../_shared/kayla-models.ts";

export interface AnswerPlan {
  model: string;
  forceWeb: boolean;
  premium: boolean;
}

export function chatAnswerPlan(category: string, question: string, models: KaylaModels = DEFAULT_MODELS): AnswerPlan {
  return {
    model: category === "simple" ? models.quick : models.deep,
    forceWeb: category === "search" || category === "critical",
    premium: wantsPremium(category, question),
  };
}

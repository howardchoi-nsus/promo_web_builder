import PromptBenchmarkManager from "./components/PromptBenchmarkManager.vue";
import WorkLogManager from "./components/WorkLogManager.vue";
import V4SiteReferences from "./components/V4SiteReferences.vue";
import * as VueRuntime from "vue/dist/vue.esm-bundler.js";
import { resolveAdminShell } from "./shell-contract.mjs";
import TemplateLayoutManager from "./components/TemplateLayoutManager.vue";
import { templateLayoutService } from "./services/template-layout-service.mjs";
import DesignTokenManager from "./components/DesignTokenManager.vue";
import { designTokenService } from "./services/design-token-service.mjs";
import { promptTemplateGroupService } from "./services/prompt-template-group-service.mjs";
import { llmModelCatalogService } from "./services/llm-model-catalog.mjs";
import LlmModelManager from "./components/LlmModelManager.vue";
import { llmModelRegistryService } from "./services/llm-model-registry-service.mjs";
import PromptVariableManager from "./components/PromptVariableManager.vue";
import { promptVariableService } from "./services/prompt-variable-service.mjs";
import SectionLayoutPresetManager from "./components/SectionLayoutPresetManager.vue";
import { sectionLayoutPresetService } from "./services/section-layout-preset-service.mjs";
import ComponentGenerationWorkspace from "./components/ComponentGenerationWorkspace.vue";
import RenderSpecEditor from "./components/RenderSpecEditor.vue";
import DirectusIntegrationSettings from "./components/DirectusIntegrationSettings.vue";
import LayoutReferenceManager from "./components/LayoutReferenceManager.vue";
import { layoutReferenceService } from "./services/layout-reference-service.mjs";

import AgentSkillManager from "./components/AgentSkillManager.vue";
import PromptSkillBindings from "./components/PromptSkillBindings.vue";

resolveAdminShell(document);
globalThis.PromoAdminBenchmarks=Object.freeze({component:PromptBenchmarkManager});
globalThis.PromoAdminWorkLogs=Object.freeze({component:WorkLogManager});
globalThis.PromoAdminV4=Object.freeze({component:V4SiteReferences});
globalThis.PromoAdminSkills=Object.freeze({manager:AgentSkillManager,bindings:PromptSkillBindings});
globalThis.Vue = VueRuntime;
globalThis.PromoAdminTemplateLayout = Object.freeze({
  service: templateLayoutService,
  component: TemplateLayoutManager,
});
globalThis.PromoAdminDesignTokens = Object.freeze({
  service: designTokenService,
  component: DesignTokenManager,
});
globalThis.PromoAdminPromptGroups = promptTemplateGroupService;
globalThis.PromoAdminModelCatalog = llmModelCatalogService;
globalThis.PromoAdminLlmModels = Object.freeze({
  service: llmModelRegistryService,
  component: LlmModelManager,
});
globalThis.PromoAdminPromptVariables = Object.freeze({
  service: promptVariableService,
  component: PromptVariableManager,
});
globalThis.PromoAdminSectionLayouts = Object.freeze({
  service: sectionLayoutPresetService,
  component: SectionLayoutPresetManager,
});
globalThis.PromoAdminComponentGeneration = Object.freeze({
  component: ComponentGenerationWorkspace,
  renderSpecEditor: RenderSpecEditor,
});
globalThis.PromoAdminIntegrations = Object.freeze({
  directusSettings: DirectusIntegrationSettings,
});
globalThis.PromoAdminLayoutReferences = Object.freeze({
  service: layoutReferenceService,
  component: LayoutReferenceManager,
});

await import("../../prototype/app.js");

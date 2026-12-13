import { z } from 'zod';

export const productReferenceSchema = z.object({
  category: z.string(),
  name: z.string(),
});

export type ProductReference = z.infer<typeof productReferenceSchema>;

export const storefrontBundleSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  items: z.array(productReferenceSchema),
  bundlePrice: z.number().nonnegative().optional(),
});

export type StorefrontBundle = z.infer<typeof storefrontBundleSchema>;

export const storefrontTrustItemSchema = z.object({
  label: z.string(),
  value: z.string(),
});

export const storefrontCompanionRuleSchema = z.object({
  sourceCategories: z.array(z.string()),
  targets: z.array(productReferenceSchema),
});

export const storefrontExperienceSchema = z.object({
  trustBar: z.object({
    highlights: z.array(storefrontTrustItemSchema),
    statusItems: z.array(storefrontTrustItemSchema),
  }),
  home: z.object({
    primaryCategories: z.array(z.string()),
    secondaryCategories: z.array(z.string()),
    fallbackQuickPicks: z.array(productReferenceSchema),
    featuredStaples: z.array(productReferenceSchema),
    // Plan 313: Al Mayor (contra pedido, despachos programados). Optional so
    // legacy experience files and fixtures without the field stay valid;
    // declared here so admin saves preserve it instead of stripping it.
    alMayor: z
      .object({
        dispatchDays: z.array(z.string()),
        items: z.array(productReferenceSchema),
        // Plan 313: ofertas contra pedido sin ficha en catálogo (precio a
        // confirmar). Opcional para archivos legacy sin el campo.
        customItems: z
          .array(
            z.object({
              name: z.string(),
              description: z.string().optional(),
            })
          )
          .optional(),
      })
      .optional(),
  }),
  bundles: z.array(storefrontBundleSchema),
  companionRules: z.array(storefrontCompanionRuleSchema),
});

export type StorefrontExperience = z.infer<typeof storefrontExperienceSchema>;

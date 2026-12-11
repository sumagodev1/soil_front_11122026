import { ContentSectionPage } from './ContentSection';

/** Content sections (Admin Panel §7.2–7.4). Each uses its own RBAC module; approve = publish. */
export function FarmerEducationPage() {
  return (
    <ContentSectionPage
      title="Farmer Educational Content"
      description="Mandatory videos and articles farmers complete in the app, in sequence. Replacing live content can require farmers to complete it again."
      tabs={[
        { slug: 'farmer-videos', label: 'Videos' },
        { slug: 'farmer-articles', label: 'Articles' },
      ]}
    />
  );
}

export function DistributorLearningPage() {
  return (
    <ContentSectionPage
      title="Distributor Learning Content"
      description="Videos and articles for distributors chosen by role, area or name (new distributors who match are included), with an optional due date."
      tabs={[
        { slug: 'distributor-videos', label: 'Videos' },
        { slug: 'distributor-articles', label: 'Articles' },
      ]}
    />
  );
}

export function KnowledgePage() {
  return (
    <ContentSectionPage
      title="Knowledge Centre"
      description="Videos, articles and FAQs in the Farmer app, with tags and crop tags. Pinned items show first."
      tabs={[
        { slug: 'knowledge-videos', label: 'Videos' },
        { slug: 'knowledge-articles', label: 'Articles' },
        { slug: 'faqs', label: 'FAQs' },
      ]}
    />
  );
}

export function TechnologyPage() {
  return (
    <ContentSectionPage
      title="SCT Technology"
      description="The technology overview and the 4 Pillars and 3 Principles cards shown in the Farmer app."
      tabs={[{ slug: 'technology', label: 'Cards' }]}
    />
  );
}

export function CropGuidancePage() {
  return (
    <ContentSectionPage
      title="Crop Guidance"
      description="Crop-wise guidance by category and stage, with related products and knowledge content."
      tabs={[{ slug: 'crop-guidance', label: 'Guidance' }]}
    />
  );
}

export function BannersPage() {
  return (
    <ContentSectionPage
      title="Banners"
      description="Farmer app home banners: an image per language, what tapping it opens, and the dates it shows."
      tabs={[{ slug: 'banners', label: 'Banners' }]}
    />
  );
}

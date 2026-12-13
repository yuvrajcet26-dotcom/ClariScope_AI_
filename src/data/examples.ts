export interface SampleRequest {
  id: string;
  label: string;
  text: string;
}

export const MAIN_DEMO_REQUEST = 'Build a modern website quickly.';

export const SAMPLE_REQUESTS: SampleRequest[] = [
  {
    id: 'test-1-modern-website',
    label: 'Modern website (demo)',
    text: MAIN_DEMO_REQUEST,
  },
  {
    id: 'test-2-photographer-portfolio',
    label: 'Photographer portfolio',
    text: 'Develop a three-page portfolio website for a photographer. Include a gallery and contact form. Complete it by 20 December 2026.',
  },
  {
    id: 'test-3-clothing-ecommerce',
    label: 'Clothing e-commerce',
    text: 'Create an e-commerce website for my clothing brand with product listings, shopping cart and online payments.',
  },
  {
    id: 'test-4-coaching-institute',
    label: 'Coaching institute',
    text: 'Build a simple website for my coaching institute.',
  },
  {
    id: 'test-5-improve-website',
    label: 'Improve existing site',
    text: 'Improve my existing website and make it more user friendly.',
  },
];

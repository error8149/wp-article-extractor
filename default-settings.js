import categories from './categories.json' assert { type: 'json' };

export const WP_EXTRACTOR_DEFAULTS = {
  postTemplate: '{{title}}\n{{author}}\nPublish Date: {{date}}\nPublished In: {{source}}\n\n{{content}}',
  mapping: categories,
  autoTags: true,
  autoDownload: true,
  pasteImages: true,
  dateFormat: 'MMMM D, YYYY',
  prefilledCategories: 'Economy, Finance, IT',
  categoryDictionary: categories,
  sourceMapping: {
    'radio.gov.pk': 'Radio Pakistan',
    'samaa.tv': 'Samaa TV',
    'dunyanews.tv': 'Dunya News',
    'tribune.com.pk': 'The Express Tribune',
    'brecorder.com': 'Business Recorder',
    'arabnews.com': 'Arab News',
    'wsj.com': 'The Wall Street Journal',
    'app.com.pk': 'Associated Press of Pakistan',
    'mettisglobal.news': 'Mettis Global',
    'propakistani.pk': 'ProPakistani'
  },
  ignoredAuthors: ['MG News', 'Mettis Global', 'Mettis Link News', 'Admin', 'Associated Press of Pakistan', 'APP']
};

# Static timeline generator

Easily create a static timeline webpage like my [Wikimedia timeline](https://www.mollywhite.net/wikimedia-timeline/). Check out a preview of this sample site, deployed with GitHub Pages: https://molly.github.io/static-timeline-generator/.

Now including an editor and the ability to add source documents with a pop-up preview.

**Contents**

- [Install](#install)
- [Visual editor](#visual-editor)
  - [Where your files go](#where-your-files-go)
  - [Private content and first run](#private-content-and-first-run)
- [Customize](#customize)
  - [Primary content](#primary-content)
  - [Meta](#meta)
- [Additional customization](#additional-customization)
- [Deploy](#deploy)
  - [Updating the site](#updating-the-site)
  - [GitHub Pages](#github-pages)
  - [Other services](#other-services)
- [Responsiveness](#responsiveness)
- [Browser compatibility](#browser-compatibility)
- [Under the hood](#under-the-hood)

![Screenshot of a timeline page with dummy content](docs/browser.png)

## Install

Clone or download this repository.

### One-click (Windows)

No typing needed: everything is done by double-clicking these files, in order.

- **`0.Prequisites.bat`** (run first, and again any time to check for updates): gets everything the editor and the build need. It never installs anything without asking (mainly Git and Node.JS but also Python).

It will do all the Command-based Dev Work for you.

- **`1.Open_Editor.bat`**: starts the editor and opens it in your browser. Keep the black terminal window open while you work; close it to stop the editor.

This allows you to one-click host a visual-based editor for your project.

- **`2.Build_Site.bat`**: generates the finished website into the `_site` folder and opens that folder. Has a log so you know what's going on and how long it took. Pretty nice.


- **`3.Toggle_GitSiteIgnore.bat`** (optional, only for GitHub Pages): switches git's ignoring of the `_site` folder off, so you can commit and push the built site. Click it again to switch it back on. See [GitHub Pages](#github-pages).


- **`4.Clean_ProjectFolder.bat`** (optional): returns the folder to a clean copy of the project, for example before zipping it up, sharing it or making a clean deployment. It lists everything that was downloaded or built, with sizes:
  - the `node_modules` folder (the packages, usually around 80 MB);
  - the built website in `_site`;
  - logs, unfinished editor save files (`*.tmp`) and system clutter such as `Thumbs.db`.

 It will ask you before deleting anything, but it won't touch your documents, images, or other backups.


### Visual editor - From The Command Line

```
npm install
npm run editor
```

Then open http://localhost:3030 for the editor. A live preview of the site runs at http://localhost:8080 and rebuilds every time you save. Use `npm run editor:no-preview` if you only want the editor.

**Optionally**: Run `1.Open_Editor.bat`

# Visual Editor

- **Entries** can be added and edited in any order. They are always sorted by date when the site is built (oldest or newest first, set in _Page settings_).
- **Tags**: create them once (with optional _groups_), then click to add them to entries. Renaming a tag updates every entry that uses it. Readers filter the timeline by clicking tags: click once to **show** entries with that tag, or click the ⊘ beside it to **hide** them. Shown tags can be combined as _any_ or _all_. Filtered views are saved in the URL, so they can be shared.
- **Icons**: search all Font Awesome Free icons (including synonyms, e.g. “money”, “law”) or browse by category.
- **Colors**: pick a preset, any color with the color picker, or type a hex code.
- **Source documents**: upload (or link) PDFs, images, audio, video or YouTube/Vimeo links, or cite any web page (a lecture, article, archive…) — those show with a globe icon and open in a new tab instead of the popup. Uploaded files are stored in `src/sources/` (see [Where your files go](#where-your-files-go)). On the site:
  - images, PDFs, other documents and videos open in a popup viewer. Images can be zoomed (scroll wheel, pinch, double-click, +/−) and dragged; PDFs open in the browser's PDF viewer; videos play in a smaller window so the timeline stays visible. Arrow keys move between an entry's documents.
  - audio plays right under its link, without a popup.
  - while audio or video plays, the rest of the page is greyed out. The entry that's playing stays bright, and so does the video window. If the reader has filtered by tags, the shown entries that share one of those tags with the playing entry stay bright too. (For example, filtered by "bambi" and "flower", a playing entry tagged only "flower" keeps every shown "flower" entry bright.)
- **Cite another entry**: an entry can list another entry of the timeline as a source. In the editor, click _Cite another entry_ and pick it from a searchable list (no typing IDs). The citation keeps pointing to the right entry even if that entry's ID changes; if you delete a cited entry, the editor offers to remove its citations too. On the site, clicking the citation previews that entry in the popup, with a **Jump to entry** button underneath; a _Jump to entry_ link also sits under the citation itself. Jumping clears any tag filters that hide the entry, scrolls to it and briefly highlights it.
- **Hover previews** (on computers with a mouse): hovering a cited entry, or its _Jump to entry_ link, shows a small preview of that entry beside the cursor. Documents that open in the popup show a pop-out icon, audio shows a play icon, and links that open elsewhere say "Open in New Tab".
- **Unique entries**: every entry always gets its own unique ID. If one is not given, it will be provided, sequentially, based on existing entries.

Everything is stored in `src/_data/timeline.json` (you can still edit it by hand). A backup of that file is made in `editor/backups/` each time the editor starts.

### Generating The Timeline - From The Command Line

Run `npm install` from the directory first. `npm run-script serve` will build the project and serve the static files locally at http://localhost:8080. `npm run-script build` just runs the build step without starting the development server.

**Optionally** - Just run `2.Build_Site.bat`.

### Where your files go

| What                                                 | Where to put it           | Notes                                                                                                                           |
| ---------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Your timeline (entries, tags, page settings)         | `src/_data/timeline.json` | Written by the editor. Created from `templates/timeline.json` if it's missing.                                                  |
| Source documents (PDFs, scans, images, audio, video) | `src/sources/`            | Files uploaded in the editor land here. You can also copy files in yourself, then add them to an entry with _Already uploaded_. |
| Images shown inside entries                          | `src/img/uploads/`        | Same as above, for the _Image_ section of an entry.                                                                             |
| Favicon and sharing image                            | `src/img/`                | See [Additional customization](#additional-customization).                                                                      |
| **The finished website**                             | `_site/`                  | Made by `2.Build_Site.bat` (or `npm run build`). Don't edit it: it's rebuilt every time.                                        |

The editor and the build only look in these folders. In an entry, a document is referred to by its path inside `src`, for example `sources/report.pdf` or `img/uploads/photo.jpg`. Subfolders are fine (`sources/1998/report.pdf`).

When you build, everything the site needs is copied into `_site`: the page, styles, scripts, icons, **all of your documents from `src/sources/`** and **all images from `src/img/`**. All links inside it are relative, so `_site` is the whole website in one folder. Upload its contents to any web host (or open `_site/index.html` to look at it). Each build first removes what the previous build made, so documents you delete don't linger. Anything else you put in `_site` yourself (such as a `CNAME` file for a custom domain) is kept. The build also adds an empty `.nojekyll` file, which makes GitHub Pages serve the folder exactly as built.

### Private content and first run

The **PRIVATE CONTENT** section at the top of `.gitignore` blocks your own material from being included in git, so it is never committed or pushed by accident. It blocks:

- `src/_data/timeline.json`: your entries, tags and page settings
- everything inside `src/sources/`: your source documents
- everything inside `src/img/uploads/`: your entry images
- everything inside `_site/`: the built website, which contains all of the above

The folders themselves stay in the repository, each kept by an empty `.gitkeep` placeholder, so a fresh copy starts with clean, empty folders ready to use.

Because your files aren't in the repository, a fresh copy of the project won't have them. The first time you start the editor (`npm run editor`) or build the site (`npm run build` / `npm run serve`), anything missing is created automatically: `timeline.json` is copied from the example in `templates/timeline.json`, and any missing folders and `.gitkeep` placeholders are made. Existing files are never overwritten. You can also run this step on its own with `npm run setup`.

**To publish the built site with GitHub Pages, you don't need to edit this section by hand**. Simply run `3.Toggle_GitSiteIgnore.bat` to switch the `_site` lines off and on (see [GitHub Pages](#github-pages)) on your Github Repository Project.

## Customize

All of the content now lives in `src/_data/timeline.json` (the easiest way to change it is the visual editor above). The fields are the same as below. In addition, `color` may be any hex code (e.g. `#8e44ad`), `faprefix` may be `fas`, `far` or `fab`, and entries may have `sources`: a list of `{ src, title, caption, type }` where `type` is optional (`image`, `pdf`, `audio`, `video`, `embed`, `link`, `entry` or `other`; web addresses that are not a media file default to `link`, which opens in a new tab). For `entry`, `src` is the ID of the entry being cited, e.g. `{ "type": "entry", "src": "cat" }`.

### Primary content

- `header` (HTML, optional): The content to display in the header at the top of the page.
- `footer` (HTML, optional): The content to display in the footer at the bottom of the page.
- `entries` (array of objects, **required**): The list of entries to display on the timeline, in the order they should display.
  - `id` (string, **required**): A unique ID for this timeline entry.
  - `categories` (array of strings, optional): A list of categories that apply to this entry. These will show up as checkboxes at the top of the page, and allow readers to filter the timeline. They may not contain commas. They can be hyphen or space separated (`sample category` or `sample-category` will both display on the page as `Sample category`). Entries without any categories will always display.
  - `color` (string, optional): The color of the circle that displays on the timeline line. The options already defined are `green`, `red`, and `grey`. You can define additional colors in `css/custom.css` (see below).
  - `faicon` (string, optional): The name of a Font Awesome icon to use in the circle on the timeline line. [Explore the options](https://fontawesome.com/v5.15/icons?d=gallery&p=2&s=solid&m=free). This is just the icon name (without the `fa-` prefix). For example: `anchor`.
  - `datetime` (string, either `datetime` or `date` must be present): A date and time specifier for the item. This can be in [any format that `moment.js` recognizes](https://momentjs.com/docs/#/parsing/string/). I normally do "YYYY-MM-DD HH-SS". If there is no time, only a date, use the `date` parameter instead of `datetime`.
  - `date` (string, either `datetime` or `date` must be present): A date specifier for the item. "YYYY-MM-DD".
  - `title` (HTML, **required**): The title of the timeline entry.
  - `image` (optional): An image to display in the entry
    - `src` (string, required): A direct URL to the image file to be embedded on the page, or a relative link to an image in this directory (for example `img/filename.png`).
    - `link` (string, optional): A hyperlink to the page containing the image, if you'd like people to be able to click it to see a larger version, etc.
    - `alt` (string, optional): [Alt text](https://supercooldesign.co.uk/blog/how-to-write-good-alt-text) describing the image.
    - `caption` (HTML, optional): A caption describing the image.
  - `body` (HTML, **required**): The text of the timeline entry. If you want multiple paragraphs, you have to include `<p>` tags yourself; otherwise, it will be added.
  - `links` (array of objects, optional): An array of links to display at the bottom of the entry.
    - `href` (string, **required**): The target of the link.
    - `linkText` (HTML, **required**): Link text.
    - `extraText` (HTML, optional): Extra HTML to display at the end of the link.

### Meta

- `pageTitle` (string, **required**): The text to go in the `<title>` tag, to set the title of the page in the browser.
- `pageDescription` (string, optional): Page description to go into [meta](https://www.w3schools.com/tags/tag_meta.asp) tags.
- `pageAuthor` (string, optinal): Page author to go into [meta](https://www.w3schools.com/tags/tag_meta.asp) tags.

## Additional customization

If you would like to add more color options for the circles on the timeline, you can edit the `src/css/custom.css` file to add your own. You can use [this tool](https://htmlcolorcodes.com/) to pick colors and get their hex color codes. They are defined like so:

```css
.timeline-icon.yourcolorhere {
  background-color: #hexcolorcode;
}
```

You would then use `color: yourcolorhere` in `src/_data/timeline.json` (or pick any color in the editor).

Replace the images in the `src/img` folder to customize the page [favicon](https://blog.hubspot.com/website/what-is-a-favicon) and [OpenGraph image](https://blog.hubspot.com/marketing/open-graph-tags-facebook-twitter-linkedin).

## Deploy

**Before deploying on GitHub:** git ignores your built site by default (the `_site/*` and `!_site/.gitkeep` lines in the **PRIVATE CONTENT** section at the top of `.gitignore`), so it can't be pushed. To publish the site, double-click **`3.Toggle_GitSiteIgnore.bat`**: it takes out just those two lines (leaving a note where they were), and clicking it again puts them back. See [GitHub Pages](#github-pages).

If you also want your _source_ material in the repository (`src/_data/timeline.json`, `src/sources/`, `src/img/uploads/`), for example as a backup or to edit from another computer, remove the whole **PRIVATE CONTENT** section instead: everything from the `PRIVATE CONTENT` heading down to the `end of PRIVATE CONTENT` line. Keep the rest of `.gitignore` as it is. See [Private content and first run](#private-content-and-first-run).

Double-click `2.Build_Site.bat` (or run `npm run-script build`). The `_site` folder it opens is the complete website: HTML, styles, scripts, icons, and every document and image from `src/sources/` and `src/img/`. Upload everything inside `_site` to any static host, for example by dragging the folder into Netlify Drop or copying it to your server. See [Where your files go](#where-your-files-go).

### Updating the site

The editor only works on your own computer. GitHub Pages (like most hosts) can only serve finished files and can't run programs, so the editor can't save, upload or rebuild anything there. The editor isn't part of `_site` either, so it's never uploaded. It also has no login, so this keeps strangers from editing your timeline. The live preview at http://localhost:8080 is only on your computer too.

To change your public site:

1. Edit with `1.Open_Editor.bat` and check the result in the local preview.
2. Build with `2.Build_Site.bat`.
3. Upload the new contents of `_site` to your host, replacing the old ones. **If you are using GitHub Pages**, use `3.Toggle_GitSiteIgnore.bat` to push the `_site` folder and properly deploy.

The public site only changes when you upload a new `_site`.

### GitHub pages

To deploy your static site on GitHub pages (free):

1. Build the site with `2.Build_Site.bat`.
2. Double-click **`3.Toggle_GitSiteIgnore.bat`**. It tells you whether `_site` is now _allowed_ in git or _ignored_ again; you want _allowed_. It only edits `.gitignore`; it never commits or pushes anything itself.
3. Commit the built site: `git add _site`, then `git commit -m "Update site"`.
4. Create (or update) a branch containing the static files in the root directory by running `git subtree push --prefix _site origin gh-pages`. The first time, go to your repository's Settings > Pages options and choose "Deploy from a branch", then select `gh-pages` as the branch.
5. Optional: double-click `3.Toggle_GitSiteIgnore.bat` again to switch the ignoring back on, so the built site isn't committed by accident until your next update. Files you already committed stay in git; switching the lines back on only stops new changes being picked up.

Each time you update the site, repeat these steps: build, make sure `_site` is allowed, commit, push.

**Remember:** `_site` contains every document in `src/sources/` and every image in `src/img/`, so pushing it makes them public, even if the repository is private (GitHub Pages sites are public on free plans).

<img src="docs/gh-pages-config.png" alt="Github Pages config settings. Under 'Build and deployment', Source is set to 'Deploy from a branch', branch is set to 'gh-pages', and the folder is set to '/ (root)'." width="500"/>

### Other services

There are some good tutorials out there for deploying a static site on various other free services. A few are listed below.

You can also look for tutorials on how to deploy a site built with [eleventy](https://www.11ty.dev/), since that's what's powering this project. Some webhosting services like Vercel specifically support eleventy in some really handy ways.

- [Netlify](https://www.netlify.com/blog/2016/10/27/a-step-by-step-guide-deploying-a-static-site-or-single-page-app/)
- [Vercel](https://vercel.com/guides/deploying-eleventy-with-vercel)
- [Render](https://render.com/)
  - Create a new Static Site on Render
  - Set "build command" to `npm run-script build`
  - Set "publish directory" to `_site`

## Responsiveness

Timelines will render well on tablets:

<img src="docs/tablet.png" alt="Screenshot rendered on a tablet device" width="500"/>

or mobile devices:

<img src="docs/phone.png" alt="Screenshot rendered on a phone" width="400"/>

## Browser compatibility

This should work well on all modern browsers. IE <9 is not supported.

Without JavaScript enabled, the page degrades gracefully. However, posts will show in a single-column timeline and filters will not show.

## Under the hood

This project uses

- [11ty](https://www.11ty.dev) v3
- [EJS](https://ejs.co/) (through [@11ty/eleventy-plugin-ejs](https://github.com/11ty/eleventy-plugin-ejs))
- [Sass](https://sass-lang.com/) with [Autoprefixer](https://github.com/postcss/autoprefixer)
- [moment.js](https://momentjs.com/)
- [Font Awesome Free](https://fontawesome.com/) v7 (served from the site itself)
- [normalize.css](https://github.com/necolas/normalize.css)
- [classlist-polyfill](https://github.com/eligrey/classList.js)

Code style is checked with `npm run lint` ([ESLint](https://eslint.org/)) and `npm run prettier` ([Prettier](https://prettier.io/)).

It is released under the [MIT license](https://github.com/molly/static-timeline-generator/blob/main/LICENSE).

TCGF SERMON LIBRARY
===================
Drop PDFs into folders, run one script, and you get a searchable website
(one page per sermon, one per series, plus a library home with full-text
search) that you embed in your Subsplash SnapPages site.

ONE-TIME SETUP
1. Install Python (python.org) and, in a Command Prompt:  pip install pypdf
2. Make a free GitHub account and a new PUBLIC repository named  sermon-library
   (use GitHub Desktop, or `git init` in this folder and connect it to the repo).
3. Repo Settings > Pages > Deploy from a branch > main > folder  /docs
4. Open config.json and set base_url to
      https://YOUR-GITHUB-NAME.github.io/sermon-library/
   (use your real GitHub name). You can also change site_title and tagline.

ADDING SERMONS (every time)
1. Put PDFs in library/<Series>/<Sermon>/  (see library/HOW-TO-ADD-SERMONS.txt)
2. Double-click preview.bat to check it on your computer (optional)
3. Double-click publish.bat. It rebuilds, then commits and pushes to GitHub.
   The live site updates in about a minute.
   (No Git? Double-click build.bat, then upload the docs folder with GitHub Desktop.)

PUTTING IT ON SUBSPLASH (one time)
1. After the first publish, open embed-snippet.html (created in this folder).
2. Paste the whole thing into a code/HTML block on your SnapPages page.
3. Done. New sermons appear automatically; you never re-paste.
   To show only one series or one sermon on a page, change the iframe src
   (examples are in the comment at the bottom of the snippet).

OPTIONAL DETAILS PER SERMON / SERIES
Add a sermon.json in a sermon folder:
  {"title":"Justified by Faith","date":"2026-03-08","scripture":"Romans 3:21-31",
   "speaker":"Josh Strelecki","description":"How God declares sinners righteous."}
Add a series.json in a series folder:
  {"title":"Romans","description":"A verse-by-verse study.","order":1}
Title, date, scripture, speaker and description are searchable too.
If a file is put on the wrong tab, add to sermon.json:
  "types": {"my file name.pdf": "study-guide"}   (slides / transcript / study-guide)

NOTES
- PDFs are searched by their text. Scanned PDFs with no text layer can't be searched;
  the build lists any it finds (run OCR on them first).
- .pptx / .docx files placed in a sermon folder show up as download-only tabs.
- On phones the PDF opens/downloads instead of showing inside the page (a phone
  browser limitation); on computers it shows inline.
- Search results link straight to the page where the phrase was found.
- GitHub Pages is free for public repos. Only publish documents you're happy to have public.
- Colors and fonts (TCGF navy, gold, Figtree) live in assets/style.css.


AUTOMATIC IMPORT FROM GOOGLE DRIVE
==================================
Your Drive layout (one folder per series, one subfolder per document type) is
imported automatically:

  <your Drive folder>/Hebrews/Polished Transcripts   -> Polished Transcript tab
  <your Drive folder>/Hebrews/Study Guides           -> Study Guide tab
  <your Drive folder>/Hebrews/PowerPoint PDFs        -> Slides tab
  <your Drive folder>/Hebrews/Slides                 -> Slides tab (needs a PDF copy; .pptx alone is skipped)
  <your Drive folder>/Hebrews/Sermon Notes           -> Sermon Notes tab
  Booklets, Readable PDFs, Raw Transcripts, Recap Emails, Subsplash Links, and any
  file starting with "OLD" or containing "do not use" are skipped.
Any folder that contains those type folders counts as a series, so a new series
is picked up automatically. To skip one, add "exclude_series": ["Ceremonies", "Name"]
under "import" (Ceremonies is always skipped unless you leave it out of that list).

ONE-TIME SETUP
1. Install "Google Drive for desktop" (google.com/drive/download) and sign in to the
   Google account that owns the folder. Your Drive then appears as a drive letter, e.g. G:\My Drive
2. In config.json, set import > source to the folder that CONTAINS the series folders
   (the one holding "Hebrews" and "Letters to the Nations"). Use double backslashes.
3. In Drive, right-click that folder > Available offline (so the files are really on your PC).
4. Double-click import-preview.bat. It lists what would be imported (import-plan.csv)
   and anything that needs attention. Nothing is changed.
5. Double-click import-now.bat for the big first batch, then preview.bat to look at it,
   then publish.bat to put it online.
6. Double-click install-weekly-task.bat once. Every Monday 6:30 AM it imports new files,
   rebuilds and publishes. (Your PC must be on; to change the day/time, open Task Scheduler.)
   weekly.log records what each run did.

HOW FILES ARE MATCHED
- Series = the series folder. Sermon = the lesson number in the file name ("lesson-8",
  "Lesson 8"). Files without a lesson number are listed in import-review.txt.
- Title and date come from the Polished Transcript file name, in this form:
    2026-12-09 - Hebrews - Lesson 8 - Christ Better Than the Angels Pt. 5 (Polished Transcript).pdf
  Without one, the sermon is just called "Lesson 8" until a transcript arrives.
- To fix a file the importer can't place, add it to import-overrides.json:
    {"Letters to the Nations - Romans 5.pdf": {"lesson": 6}}
    {"some old file.pdf": {"ignore": true}}
- Google Docs (like the Hebrews Lesson 8 transcript) can't be read from the sync folder.
  Save them as PDFs (File > Download > PDF) into the same Drive folder; they're picked up next run.
- If two files fight for the same lesson and tab, the one with the dated name wins,
  otherwise the newest; the choice is noted in import-review.txt.
- The importer only adds and updates. It never deletes anything from the library.

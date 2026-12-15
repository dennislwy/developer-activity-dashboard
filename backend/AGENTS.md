- use uv package manager
- whenever endpoint changes in `app/api`, create/update `docs/endpoints.md` (group similiar endpoints by section)
- whenever database table changes, create/update `docs/database.md` (group similar tables by section)
- whenever sync worker behavior changes, create/update `docs/how-sync-worker-works.md`
- whenever core behavior changes, create/update `docs/how-backend-works.md`
- for all these documents, add Last Updated timestamp (YYYY-MM-DD HH:mm:ss) at the top of the file
-     
# For non-claude code agents only
- follow coding rules in `.claude/rules`
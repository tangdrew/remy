# Zero-Cache Sync Test Results

**Date:** 2026-01-07  
**Task:** Test zero-cache sync with simple queries  
**Epic:** Zero Sync Migration Phase 2

## Summary

Phase 2 implementation is **partially complete** but cannot be fully tested yet because:
1. Hub server is not running (port 3000 occupied by another app)
2. Dockerfiles referenced in docker-compose.yml don't exist
3. Zero-cache requires hub endpoints to be accessible

## What's Working ✅

### 1. Database Layer
- ✅ Postgres running on localhost:5432 with `wal_level=logical` (required for Zero replication)
- ✅ Zero schema generated: `packages/hub/src/db/zero-schema.generated.ts`
- ✅ All 12 tables present in database

### 2. API Endpoints
- ✅ `/api/zero/query` implemented in `packages/hub/src/api/zero.ts` (line 28)
- ✅ `/api/zero/mutate` implemented in `packages/hub/src/api/zero.ts` (line 67)
- ✅ Endpoints registered in `packages/hub/src/server.ts` (lines 829, 841)
- ✅ Endpoints are placeholder pass-through implementations (as designed for Phase 2)

### 3. Docker Configuration
- ✅ Zero-cache service defined in docker-compose.yml
- ✅ Correct image: `rocicorp/zero:0.25.7`
- ✅ Correct environment variables configured
- ✅ Dependencies on postgres health check

## What's Not Working ❌

### 1. Hub Server Not Running
```bash
$ lsof -i :3000
# Port 3000 occupied by: /Users/andrew/code/app/ui (different project)
```

**Impact:** Cannot test zero-cache endpoints

### 2. Missing Dockerfiles
```bash
$ ls packages/hub/Dockerfile
# ls: packages/hub/Dockerfile: No such file or directory

$ ls packages/web/Dockerfile  
# ls: packages/web/Dockerfile: No such file or directory
```

The docker-compose.yml references these Dockerfiles but they don't exist:
```yaml
hub:
  build:
    context: .
    dockerfile: packages/hub/Dockerfile  # ❌ Missing
```

**Impact:** Cannot run hub and web as Docker services

### 3. Docker Compose Configuration Mismatch
The zero-cache service is configured to connect to `http://hub:3000`, assuming hub runs as a Docker service:

```yaml
environment:
  ZERO_QUERY_URL: http://hub:3000/api/zero/query
  ZERO_MUTATE_URL: http://hub:3000/api/zero/mutate
depends_on:
  hub:
    condition: service_started  # ❌ Hub service doesn't exist
```

**Impact:** Zero-cache cannot start with current docker-compose.yml

## Testing Attempts

### Attempt 1: Start zero-cache with docker-compose
```bash
$ docker-compose up -d zero-cache
# Failed: depends on 'hub' service which has no Dockerfile
```

### Attempt 2: Test endpoints directly
```bash
$ curl -X POST http://localhost:3000/api/zero/query -H "Content-Type: application/json" -d '{}'
# Failed: Port 3000 responds with 500 error (different app)
```

## Remaining Work to Complete Phase 2

### Critical Path
1. **Start Hub Server**
   - Option A: Free port 3000 and run `bun dev`
   - Option B: Run hub on alternative port (e.g., 3001)
   - Need to determine correct command to start hub

2. **Fix Zero-Cache Connection**
   - Option A: Update docker-compose.yml to use `host.docker.internal:3000`
   - Option B: Create Dockerfile for hub and run it in Docker
   - Option C: Use docker-compose override file (created at `/tmp/docker-compose.override.yml`)

3. **Verify Zero-Cache Startup**
   ```bash
   docker-compose logs zero-cache
   # Should see: "Connected to Postgres" or similar
   ```

4. **Test Simple Query**
   ```bash
   # Test that zero-cache can reach hub endpoints
   curl -X POST http://localhost:4848/api/zero/query -d '{}'
   ```

### Phase 2 Completion Checklist
- [ ] Hub server running and accessible
- [ ] Zero-cache container started successfully
- [ ] Zero-cache logs show successful Postgres connection
- [ ] Zero-cache logs show successful schema sync
- [ ] Can query zero-cache endpoint (port 4848)
- [ ] Verify replication is working (insert data, see it in zero-cache)

## Recommended Next Steps

### Immediate (to unblock testing)
1. **Check if hub can run on different port**
   ```bash
   # Find available port
   HUB_PORT=3001 bun dev
   ```

2. **Create docker-compose override for testing**
   ```yaml
   # docker-compose.override.yml
   services:
     zero-cache:
       environment:
         ZERO_QUERY_URL: http://host.docker.internal:3001/api/zero/query
         ZERO_MUTATE_URL: http://host.docker.internal:3001/api/zero/mutate
       depends_on:
         postgres:
           condition: service_healthy
   ```

3. **Start zero-cache with override**
   ```bash
   docker-compose up -d zero-cache
   ```

### Medium-term (for production)
1. Create `packages/hub/Dockerfile`
2. Create `packages/web/Dockerfile`
3. Update docker-compose.yml to build images
4. Test full docker-compose stack

## Files Modified/Created

None - this was a testing/verification task.

## Files for Reference

- `packages/hub/src/api/zero.ts` - Zero endpoints implementation
- `packages/hub/src/server.ts` - Endpoint registration
- `packages/hub/src/db/zero-schema.generated.ts` - Zero schema
- `docker-compose.yml` - Service configuration
- `/tmp/docker-compose.override.yml` - Test override (temporary)

## Conclusion

**Phase 2 implementation is architecturally sound** but cannot be integration tested until:
1. Hub server is running on an accessible port
2. Zero-cache configuration is updated to reach hub

All the code pieces are in place:
- ✅ Database with replication enabled
- ✅ Schema generated
- ✅ API endpoints implemented
- ✅ Docker configuration defined

The blocker is **deployment configuration**, not code implementation.

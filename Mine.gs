#pragma once
#include <SDL2/SDL.h>
#include <cmath>
#include <algorithm>

namespace EngineCamera {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Rect {
    float x = 0.0f;
    float y = 0.0f;
    float w = 0.0f;
    float h = 0.0f;
};

class Camera2D {
public:
    Vec2 position{0.0f, 0.0f};
    Vec2 offset{0.0f, 0.0f};
    float zoom = 1.0f;
    float smoothing = 8.0f;

    bool useBounds = false;
    Rect bounds{0.0f, 0.0f, 2000.0f, 2000.0f};

    float shakeTimer = 0.0f;
    float shakeMagnitude = 0.0f;
    Vec2 shakeOffset{0.0f, 0.0f};

    void setViewport(int viewW, int viewH) {
        offset.x = viewW * 0.5f;
        offset.y = viewH * 0.5f;
    }

    void setZoom(float z) {
        zoom = std::clamp(z, 0.25f, 4.0f);
    }

    void triggerShake(float duration, float magnitude) {
        shakeTimer = std::max(shakeTimer, duration);
        shakeMagnitude = std::max(shakeMagnitude, magnitude);
    }

    void follow(const Vec2& target, float dt) {
        float t = 1.0f - std::exp(-smoothing * std::max(dt, 0.0f));
        position.x += (target.x - position.x) * t;
        position.y += (target.y - position.y) * t;
        clampToBounds();
    }

    void snapTo(const Vec2& target) {
        position = target;
        clampToBounds();
    }

    void update(float dt) {
        if (shakeTimer > 0.0f) {
            shakeTimer -= dt;
            float angle = shakeTimer * 63.0f;
            float damp = std::max(shakeTimer, 0.0f);
            shakeOffset.x = std::cos(angle) * shakeMagnitude * damp;
            shakeOffset.y = std::sin(angle * 1.3f) * shakeMagnitude * damp;
            if (shakeTimer <= 0.0f) {
                shakeTimer = 0.0f;
                shakeMagnitude = 0.0f;
                shakeOffset = {0.0f, 0.0f};
            }
        }
    }

    Vec2 worldToScreen(const Vec2& worldPos) const {
        return {
            (worldPos.x - position.x) * zoom + offset.x + shakeOffset.x,
            (worldPos.y - position.y) * zoom + offset.y + shakeOffset.y
        };
    }

    Vec2 screenToWorld(const Vec2& screenPos) const {
        float safeZoom = (zoom <= 0.001f) ? 1.0f : zoom;
        return {
            (screenPos.x - offset.x - shakeOffset.x) / safeZoom + position.x,
            (screenPos.y - offset.y - shakeOffset.y) / safeZoom + position.y
        };
    }

    SDL_FRect toScreenRect(const Rect& worldRect) const {
        Vec2 topLeft = worldToScreen({worldRect.x, worldRect.y});
        return {
            topLeft.x,
            topLeft.y,
            worldRect.w * zoom,
            worldRect.h * zoom
        };
    }

    bool isVisible(const Rect& worldRect, int viewW, int viewH) const {
        SDL_FRect r = toScreenRect(worldRect);
        return (r.x + r.w >= 0.0f && r.x <= viewW &&
                r.y + r.h >= 0.0f && r.y <= viewH);
    }

    void drawRect(SDL_Renderer* renderer, const Rect& worldRect, int viewW, int viewH, SDL_Color color) const {
        if (!renderer || !isVisible(worldRect, viewW, viewH)) return;
        SDL_FRect r = toScreenRect(worldRect);
        SDL_SetRenderDrawColor(renderer, color.r, color.g, color.b, color.a);
        SDL_RenderFillRectF(renderer, &r);
    }

    void drawWorldBorder(SDL_Renderer* renderer, int viewW, int viewH, SDL_Color color) const {
        if (!renderer || !useBounds) return;
        SDL_FRect r = toScreenRect(bounds);
        SDL_SetRenderDrawColor(renderer, color.r, color.g, color.b, color.a);
        SDL_RenderDrawRectF(renderer, &r);
    }

    void drawGrid(SDL_Renderer* renderer, int viewW, int viewH, float cellSize, SDL_Color color) const {
        if (!renderer || cellSize <= 4.0f) return;

        Vec2 topLeftWorld = screenToWorld({0.0f, 0.0f});
        Vec2 bottomRightWorld = screenToWorld({static_cast<float>(viewW), static_cast<float>(viewH)});

        float startX = std::floor(topLeftWorld.x / cellSize) * cellSize;
        float startY = std::floor(topLeftWorld.y / cellSize) * cellSize;

        SDL_SetRenderDrawColor(renderer, color.r, color.g, color.b, color.a);

        for (float x = startX; x <= bottomRightWorld.x; x += cellSize) {
            Vec2 a = worldToScreen({x, topLeftWorld.y});
            Vec2 b = worldToScreen({x, bottomRightWorld.y});
            SDL_RenderDrawLineF(renderer, a.x, a.y, b.x, b.y);
        }

        for (float y = startY; y <= bottomRightWorld.y; y += cellSize) {
            Vec2 a = worldToScreen({topLeftWorld.x, y});
            Vec2 b = worldToScreen({bottomRightWorld.x, y});
            SDL_RenderDrawLineF(renderer, a.x, a.y, b.x, b.y);
        }
    }

    void drawCrosshair(SDL_Renderer* renderer, float size = 10.0f, SDL_Color color = {255, 255, 0, 255}) const {
        if (!renderer) return;
        Vec2 center = worldToScreen(position);
        SDL_SetRenderDrawColor(renderer, color.r, color.g, color.b, color.a);
        SDL_RenderDrawLineF(renderer, center.x - size, center.y, center.x + size, center.y);
        SDL_RenderDrawLineF(renderer, center.x, center.y - size, center.x, center.y + size);
    }

    void drawTargetIndicator(SDL_Renderer* renderer, const Vec2& worldTarget, int viewW, int viewH, SDL_Color color) const {
        if (!renderer) return;
        Vec2 screenPos = worldToScreen(worldTarget);
        float margin = 24.0f;
        screenPos.x = std::clamp(screenPos.x, margin, viewW - margin);
        screenPos.y = std::clamp(screenPos.y, margin, viewH - margin);

        SDL_FRect marker{screenPos.x - 6.0f, screenPos.y - 6.0f, 12.0f, 12.0f};
        SDL_SetRenderDrawColor(renderer, color.r, color.g, color.b, color.a);
        SDL_RenderFillRectF(renderer, &marker);
    }

    void panByScreenDelta(float dx, float dy) {
        float safeZoom = (zoom <= 0.001f) ? 1.0f : zoom;
        position.x -= dx / safeZoom;
        position.y -= dy / safeZoom;
        clampToBounds();
    }

    void zoomAtScreenPoint(float factor, const Vec2& screenPoint) {
        Vec2 beforeWorld = screenToWorld(screenPoint);
        setZoom(zoom * factor);
        Vec2 afterWorld = screenToWorld(screenPoint);
        position.x += (beforeWorld.x - afterWorld.x);
        position.y += (beforeWorld.y - afterWorld.y);
        clampToBounds();
    }

    void reset(const Vec2& pos = {0.0f, 0.0f}, float z = 1.0f) {
        position = pos;
        zoom = z;
        shakeTimer = 0.0f;
        shakeMagnitude = 0.0f;
        shakeOffset = {0.0f, 0.0f};
        clampToBounds();
    }

private:
    void clampToBounds() {
        if (!useBounds) return;
        float maxX = std::max(bounds.x, bounds.x + bounds.w);
        float maxY = std::max(bounds.y, bounds.y + bounds.h);
        position.x = std::clamp(position.x, bounds.x, maxX);
        position.y = std::clamp(position.y, bounds.y, maxY);
    }
};

struct CameraRig {
    Camera2D camera;
    float deadZoneRadius = 32.0f;
    Vec2 lookAhead{0.0f, 0.0f};

    void updateFollow(const Vec2& target, const Vec2& velocity, float dt, int viewW, int viewH) {
        camera.setViewport(viewW, viewH);

        Vec2 desiredLook{velocity.x * 0.15f, velocity.y * 0.15f};
        lookAhead.x += (desiredLook.x - lookAhead.x) * std::min(1.0f, dt * 6.0f);
        lookAhead.y += (desiredLook.y - lookAhead.y) * std::min(1.0f, dt * 6.0f);

        Vec2 desired{target.x + lookAhead.x, target.y + lookAhead.y};
        float dx = desired.x - camera.position.x;
        float dy = desired.y - camera.position.y;
        float distSq = dx * dx + dy * dy;

        if (distSq > deadZoneRadius * deadZoneRadius) {
            camera.follow(desired, dt);
        }
        camera.update(dt);
    }
};

inline Vec2 lerpVec2(const Vec2& a, const Vec2& b, float t) {
    t = std::clamp(t, 0.0f, 1.0f);
    return {a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t};
}

inline float distanceSq(const Vec2& a, const Vec2& b) {
    float dx = a.x - b.x;
    float dy = a.y - b.y;
    return dx * dx + dy * dy;
}

inline bool pointInRect(const Vec2& p, const Rect& r) {
    return (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h);
}

inline Rect expandRect(const Rect& r, float amount) {
    return {r.x - amount, r.y - amount, r.w + amount * 2.0f, r.h + amount * 2.0f};
}

inline Vec2 rectCenter(const Rect& r) {
    return {r.x + r.w * 0.5f, r.y + r.h * 0.5f};
}

inline void drawDebugHud(SDL_Renderer* renderer, const Camera2D& cam, int viewW, int viewH) {
    if (!renderer) return;
    SDL_FRect bar{12.0f, 12.0f, 180.0f, 10.0f};
    SDL_SetRenderDrawColor(renderer, 40, 45, 60, 200);
    SDL_RenderFillRectF(renderer, &bar);

    float zoomRatio = std::clamp((cam.zoom - 0.25f) / 3.75f, 0.0f, 1.0f);
    SDL_FRect fill{12.0f, 12.0f, 180.0f * zoomRatio, 10.0f};
    SDL_SetRenderDrawColor(renderer, 0, 220, 255, 255);
    SDL_RenderFillRectF(renderer, &fill);

    if (cam.shakeTimer > 0.0f) {
        SDL_FRect alert{static_cast<float>(viewW) - 28.0f, 12.0f, 16.0f, 16.0f};
        SDL_SetRenderDrawColor(renderer, 255, 90, 90, 255);
        SDL_RenderFillRectF(renderer, &alert);
    }
}

} // namespace EngineCamera
#pragma once
#include <SDL2/SDL.h>
#include <vector>
#include <string>
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace EngineWorld {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Rect {
    float x = 0.0f;
    float y = 0.0f;
    float w = 0.0f;
    float h = 0.0f;
};

struct Color {
    uint8_t r = 255;
    uint8_t g = 255;
    uint8_t b = 255;
    uint8_t a = 255;
};

enum class EntityKind {
    Player,
    Enemy,
    Wall,
    Pickup,
    Projectile
};

struct Entity {
    int id = 0;
    EntityKind kind = EntityKind::Wall;
    Rect bounds{0.0f, 0.0f, 40.0f, 40.0f};
    Vec2 vel{0.0f, 0.0f};
    Color color{200, 200, 200, 255};
    float hp = 100.0f;
    float maxHp = 100.0f;
    float speed = 220.0f;
    float aiTimer = 0.0f;
    float hitFlash = 0.0f;
    bool solid = true;
    bool alive = true;
    bool grounded = false;
};

struct HitInfo {
    bool collided = false;
    Vec2 normal{0.0f, 0.0f};
    float penetration = 0.0f;
};

inline bool overlaps(const Rect& a, const Rect& b) {
    return (a.x < b.x + b.w && a.x + a.w > b.x &&
            a.y < b.y + b.h && a.y + a.h > b.y);
}

inline Vec2 centerOf(const Rect& r) {
    return {r.x + r.w * 0.5f, r.y + r.h * 0.5f};
}

inline HitInfo resolveSolid(Entity& mover, const Rect& wall) {
    HitInfo info;
    if (!overlaps(mover.bounds, wall)) return info;

    float left   = (mover.bounds.x + mover.bounds.w) - wall.x;
    float right  = (wall.x + wall.w) - mover.bounds.x;
    float top    = (mover.bounds.y + mover.bounds.h) - wall.y;
    float bottom = (wall.y + wall.h) - mover.bounds.y;

    float minX = std::min(left, right);
    float minY = std::min(top, bottom);

    info.collided = true;
    if (minX < minY) {
        info.penetration = minX;
        if (left < right) {
            mover.bounds.x -= left;
            info.normal = {-1.0f, 0.0f};
        } else {
            mover.bounds.x += right;
            info.normal = {1.0f, 0.0f};
        }
        mover.vel.x = 0.0f;
    } else {
        info.penetration = minY;
        if (top < bottom) {
            mover.bounds.y -= top;
            info.normal = {0.0f, -1.0f};
            mover.grounded = true;
        } else {
            mover.bounds.y += bottom;
            info.normal = {0.0f, 1.0f};
        }
        mover.vel.y = 0.0f;
    }
    return info;
}

struct TouchButton {
    Rect area{0.0f, 0.0f, 80.0f, 80.0f};
    Color idleColor{60, 70, 95, 160};
    Color activeColor{0, 220, 255, 220};
    bool pressed = false;
    bool justPressed = false;

    void updatePointer(Vec2 pt, bool down) {
        bool inside = (pt.x >= area.x && pt.x <= area.x + area.w &&
                       pt.y >= area.y && pt.y <= area.y + area.h);
        bool nextPressed = down && inside;
        justPressed = (nextPressed && !pressed);
        pressed = nextPressed;
    }

    void render(SDL_Renderer* r) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);
        const Color& c = pressed ? activeColor : idleColor;
        SDL_FRect fr{area.x, area.y, area.w, area.h};
        SDL_SetRenderDrawColor(r, c.r, c.g, c.b, c.a);
        SDL_RenderFillRectF(r, &fr);
        SDL_SetRenderDrawColor(r, 255, 255, 255, 150);
        SDL_RenderDrawRectF(r, &fr);
    }
};

struct HudState {
    int score = 0;
    int coins = 0;
    int wave = 1;
    float comboTimer = 0.0f;

    void addScore(int pts) {
        score += pts;
        comboTimer = 2.5f;
    }

    void update(float dt) {
        if (comboTimer > 0.0f) {
            comboTimer = std::max(0.0f, comboTimer - dt);
        }
    }

    void renderBars(SDL_Renderer* r, const Entity* player, int viewW) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);

        // شريط الصحة
        SDL_FRect bg{16.0f, 32.0f, 200.0f, 16.0f};
        SDL_SetRenderDrawColor(r, 30, 32, 42, 210);
        SDL_RenderFillRectF(r, &bg);

        float ratio = 0.0f;
        if (player && player->maxHp > 0.0f) {
            ratio = std::clamp(player->hp / player->maxHp, 0.0f, 1.0f);
        }
        SDL_FRect hpBar{16.0f, 32.0f, 200.0f * ratio, 16.0f};
        SDL_SetRenderDrawColor(r, 60, 230, 120, 240);
        SDL_RenderFillRectF(r, &hpBar);

        // مؤشر النقاط كشريط علوي
        float scoreFill = std::clamp((score % 500) / 500.0f, 0.0f, 1.0f);
        SDL_FRect sBar{static_cast<float>(viewW) - 176.0f, 32.0f, 160.0f * scoreFill, 10.0f};
        SDL_SetRenderDrawColor(r, 255, 205, 60, 230);
        SDL_RenderFillRectF(r, &sBar);
    }
};

class WorldScene {
private:
    int nextId = 1;

public:
    std::vector<Entity> entities;
    HudState hud;
    float gravity = 0.0f; // 0 للـ Top-Down، أو 900 للمنصات
    Rect worldBounds{0.0f, 0.0f, 2000.0f, 1500.0f};

    struct EventOut {
        bool playerHit = false;
        bool enemyDied = false;
        bool pickupCollected = false;
        Vec2 eventPos{0.0f, 0.0f};
    };

    void clear() {
        entities.clear();
        nextId = 1;
        hud = HudState{};
    }

    int spawn(EntityKind kind, Rect bounds, Color color, float speed = 200.0f, bool solid = true) {
        Entity e;
        e.id = nextId++;
        e.kind = kind;
        e.bounds = bounds;
        e.color = color;
        e.speed = speed;
        e.solid = solid;
        e.hp = (kind == EntityKind::Enemy) ? 40.0f : 100.0f;
        e.maxHp = e.hp;
        entities.push_back(e);
        return e.id;
    }

    Entity* findPlayer() {
        for (auto& e : entities) {
            if (e.alive && e.kind == EntityKind::Player) return &e;
        }
        return nullptr;
    }

    const Entity* findPlayer() const {
        for (const auto& e : entities) {
            if (e.alive && e.kind == EntityKind::Player) return &e;
        }
        return nullptr;
    }

    void spawnProjectile(Vec2 origin, Vec2 dir, float speed = 560.0f) {
        float len = std::sqrt(dir.x * dir.x + dir.y * dir.y);
        if (len <= 0.001f) dir = {1.0f, 0.0f};
        else { dir.x /= len; dir.y /= len; }

        int id = spawn(EntityKind::Projectile, {origin.x - 6.0f, origin.y - 6.0f, 12.0f, 12.0f},
                       {255, 240, 90, 255}, speed, false);
        for (auto& e : entities) {
            if (e.id == id) {
                e.vel = {dir.x * speed, dir.y * speed};
                e.aiTimer = 1.6f; // عمر الطلقة
                break;
            }
        }
    }

    EventOut update(float dt, Vec2 moveInput) {
        EventOut out;
        dt = std::clamp(dt, 0.0f, 0.05f);
        hud.update(dt);

        Entity* player = findPlayer();
        if (player) {
            float len = std::sqrt(moveInput.x * moveInput.x + moveInput.y * moveInput.y);
            if (len > 1.0f) { moveInput.x /= len; moveInput.y /= len; }
            player->vel.x = moveInput.x * player->speed;
            if (gravity <= 0.0f) {
                player->vel.y = moveInput.y * player->speed;
            }
        }

        // تحديث الحركة والذكاء الاصطناعي البسيط
        for (auto& e : entities) {
            if (!e.alive) continue;
            if (e.hitFlash > 0.0f) e.hitFlash = std::max(0.0f, e.hitFlash - dt);

            if (e.kind == EntityKind::Enemy && player) {
                Vec2 pCenter = centerOf(player->bounds);
                Vec2 eCenter = centerOf(e.bounds);
                float dx = pCenter.x - eCenter.x;
                float dy = pCenter.y - eCenter.y;
                float dist = std::sqrt(dx * dx + dy * dy);
                if (dist > 1.0f && dist < 650.0f) {
                    e.vel.x = (dx / dist) * e.speed;
                    if (gravity <= 0.0f) e.vel.y = (dy / dist) * e.speed;
                }
            } else if (e.kind == EntityKind::Projectile) {
                e.aiTimer -= dt;
                if (e.aiTimer <= 0.0f) { e.alive = false; continue; }
            }

            if (gravity > 0.0f && (e.kind == EntityKind::Player || e.kind == EntityKind::Enemy)) {
                e.vel.y += gravity * dt;
            }

            e.grounded = false;
            e.bounds.x += e.vel.x * dt;
            e.bounds.y += e.vel.y * dt;

            // حدود العالم
            e.bounds.x = std::clamp(e.bounds.x, worldBounds.x, worldBounds.x + worldBounds.w - e.bounds.w);
            e.bounds.y = std::clamp(e.bounds.y, worldBounds.y, worldBounds.y + worldBounds.h - e.bounds.h);
        }

        // حل التصادم مع الجدران الصلبة
        for (auto& mover : entities) {
            if (!mover.alive || !mover.solid || mover.kind == EntityKind::Wall) continue;
            for (const auto& wall : entities) {
                if (!wall.alive || !wall.solid || wall.kind != EntityKind::Wall) continue;
                resolveSolid(mover, wall.bounds);
            }
        }

        // تفاعلات الطلقات والالتقاط والضرر
        for (auto& a : entities) {
            if (!a.alive) continue;

            if (a.kind == EntityKind::Projectile) {
                for (auto& b : entities) {
                    if (!b.alive) continue;
                    if (b.kind == EntityKind::Wall && overlaps(a.bounds, b.bounds)) {
                        a.alive = false;
                        out.eventPos = centerOf(a.bounds);
                        break;
                    }
                    if (b.kind == EntityKind::Enemy && overlaps(a.bounds, b.bounds)) {
                        a.alive = false;
                        b.hp -= 20.0f;
                        b.hitFlash = 0.14f;
                        out.eventPos = centerOf(b.bounds);
                        if (b.hp <= 0.0f) {
                            b.alive = false;
                            out.enemyDied = true;
                            hud.addScore(100);
                        }
                        break;
                    }
                }
            } else if (a.kind == EntityKind::Player) {
                for (auto& b : entities) {
                    if (!b.alive || &a == &b) continue;
                    if (!overlaps(a.bounds, b.bounds)) continue;

                    if (b.kind == EntityKind::Pickup) {
                        b.alive = false;
                        hud.coins += 1;
                        hud.addScore(50);
                        out.pickupCollected = true;
                        out.eventPos = centerOf(b.bounds);
                    } else if (b.kind == EntityKind::Enemy && a.hitFlash <= 0.0f) {
                        a.hp -= 10.0f;
                        a.hitFlash = 0.45f;
                        out.playerHit = true;
                        out.eventPos = centerOf(a.bounds);
                        if (a.hp < 0.0f) a.hp = 0.0f;
                    }
                }
            }
        }

        // تنظيف الكائنات الميتة
        entities.erase(
            std::remove_if(entities.begin(), entities.end(), [](const Entity& e) { return !e.alive; }),
            entities.end()
        );

        return out;
    }

    void render(SDL_Renderer* r, Vec2 camPos, Vec2 camOffset, float zoom, int viewW, int viewH) const {
        if (!r) return;
        for (const auto& e : entities) {
            if (!e.alive) continue;
            float sx = (e.bounds.x - camPos.x) * zoom + camOffset.x;
            float sy = (e.bounds.y - camPos.y) * zoom + camOffset.y;
            float sw = e.bounds.w * zoom;
            float sh = e.bounds.h * zoom;

            if (sx + sw < 0 || sy + sh < 0 || sx > viewW || sy > viewH) continue;

            SDL_FRect rect{sx, sy, sw, sh};
            Color col = e.color;
            if (e.hitFlash > 0.0f) col = {255, 255, 255, 255};

            SDL_SetRenderDrawColor(r, col.r, col.g, col.b, col.a);
            SDL_RenderFillRectF(r, &rect);
        }
        hud.renderBars(r, findPlayer(), viewW);
    }
};

} // namespace EngineWorld
#pragma once
#include <SDL2/SDL.h>
#include <vector>
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace EngineParticles {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct ColorRGBA {
    uint8_t r = 255;
    uint8_t g = 255;
    uint8_t b = 255;
    uint8_t a = 255;
};

struct Particle {
    Vec2 pos{0.0f, 0.0f};
    Vec2 vel{0.0f, 0.0f};
    float size = 6.0f;
    float life = 0.0f;
    float maxLife = 1.0f;
    float drag = 1.5f;
    float gravity = 180.0f;
    ColorRGBA startColor{255, 220, 90, 255};
    ColorRGBA endColor{255, 60, 40, 0};
    bool active = false;
};

struct EmitterConfig {
    Vec2 origin{0.0f, 0.0f};
    float minSpeed = 40.0f;
    float maxSpeed = 220.0f;
    float minAngle = 0.0f;
    float maxAngle = 6.2831853f;
    float minLife = 0.25f;
    float maxLife = 0.9f;
    float minSize = 3.0f;
    float maxSize = 10.0f;
    float drag = 1.2f;
    float gravity = 240.0f;
    float spawnRate = 30.0f;
    ColorRGBA startColor{0, 220, 255, 255};
    ColorRGBA endColor{255, 80, 160, 0};
};

class ParticleSystem {
private:
    std::vector<Particle> pool;
    uint32_t rngState = 0x1337BEEFu;
    float spawnAccumulator = 0.0f;

    uint32_t nextRand() {
        rngState ^= rngState << 13;
        rngState ^= rngState >> 17;
        rngState ^= rngState << 5;
        return rngState;
    }

    float randRange(float lo, float hi) {
        if (hi <= lo) return lo;
        float t = static_cast<float>(nextRand() & 0x00FFFFFFu) / static_cast<float>(0x01000000u);
        return lo + (hi - lo) * t;
    }

    static uint8_t lerpU8(uint8_t a, uint8_t b, float t) {
        t = std::clamp(t, 0.0f, 1.0f);
        return static_cast<uint8_t>(a + (b - a) * t);
    }

    int findFreeSlot() {
        for (size_t i = 0; i < pool.size(); ++i) {
            if (!pool[i].active) return static_cast<int>(i);
        }
        return -1;
    }

public:
    EmitterConfig config;
    bool continuous = false;

    explicit ParticleSystem(size_t capacity = 512) {
        pool.resize(capacity);
    }

    void seed(uint32_t s) {
        if (s != 0) rngState = s;
    }

    void clear() {
        for (auto& p : pool) p.active = false;
        spawnAccumulator = 0.0f;
    }

    size_t activeCount() const {
        size_t count = 0;
        for (const auto& p : pool) {
            if (p.active) ++count;
        }
        return count;
    }

    void spawnOne(const EmitterConfig& cfg) {
        int idx = findFreeSlot();
        if (idx < 0) return;

        Particle& p = pool[idx];
        float angle = randRange(cfg.minAngle, cfg.maxAngle);
        float speed = randRange(cfg.minSpeed, cfg.maxSpeed);

        p.pos = cfg.origin;
        p.vel = {std::cos(angle) * speed, std::sin(angle) * speed};
        p.size = randRange(cfg.minSize, cfg.maxSize);
        p.maxLife = std::max(0.05f, randRange(cfg.minLife, cfg.maxLife));
        p.life = p.maxLife;
        p.drag = cfg.drag;
        p.gravity = cfg.gravity;
        p.startColor = cfg.startColor;
        p.endColor = cfg.endColor;
        p.active = true;
    }

    void burst(Vec2 origin, int count, ColorRGBA startCol = {255, 190, 60, 255}, ColorRGBA endCol = {255, 40, 40, 0}) {
        EmitterConfig cfg = config;
        cfg.origin = origin;
        cfg.startColor = startCol;
        cfg.endColor = endCol;
        cfg.minAngle = 0.0f;
        cfg.maxAngle = 6.2831853f;

        for (int i = 0; i < count; ++i) {
            spawnOne(cfg);
        }
    }

    void emitTrail(Vec2 origin, Vec2 dir, int count = 3) {
        EmitterConfig cfg = config;
        cfg.origin = origin;
        float baseAngle = std::atan2(dir.y, dir.x) + 3.14159265f;
        cfg.minAngle = baseAngle - 0.45f;
        cfg.maxAngle = baseAngle + 0.45f;
        cfg.minSpeed = 30.0f;
        cfg.maxSpeed = 120.0f;
        cfg.minLife = 0.15f;
        cfg.maxLife = 0.4f;
        cfg.gravity = 0.0f;

        for (int i = 0; i < count; ++i) {
            spawnOne(cfg);
        }
    }

    void update(float dt) {
        dt = std::clamp(dt, 0.0f, 0.05f);

        if (continuous && config.spawnRate > 0.0f) {
            spawnAccumulator += dt * config.spawnRate;
            int toSpawn = static_cast<int>(spawnAccumulator);
            spawnAccumulator -= static_cast<float>(toSpawn);
            for (int i = 0; i < toSpawn; ++i) {
                spawnOne(config);
            }
        }

        for (auto& p : pool) {
            if (!p.active) continue;

            p.life -= dt;
            if (p.life <= 0.0f) {
                p.active = false;
                continue;
            }

            float damping = std::max(0.0f, 1.0f - p.drag * dt);
            p.vel.x *= damping;
            p.vel.y = p.vel.y * damping + p.gravity * dt;

            p.pos.x += p.vel.x * dt;
            p.pos.y += p.vel.y * dt;
        }
    }

    void render(SDL_Renderer* renderer, Vec2 camPos = {0.0f, 0.0f}, Vec2 camOffset = {0.0f, 0.0f}, float zoom = 1.0f) const {
        if (!renderer) return;

        SDL_SetRenderDrawBlendMode(renderer, SDL_BLENDMODE_BLEND);

        for (const auto& p : pool) {
            if (!p.active) continue;

            float ratio = 1.0f - (p.life / p.maxLife);
            uint8_t r = lerpU8(p.startColor.r, p.endColor.r, ratio);
            uint8_t g = lerpU8(p.startColor.g, p.endColor.g, ratio);
            uint8_t b = lerpU8(p.startColor.b, p.endColor.b, ratio);
            uint8_t a = lerpU8(p.startColor.a, p.endColor.a, ratio);

            float currentSize = p.size * (1.0f - 0.55f * ratio) * zoom;
            float sx = (p.pos.x - camPos.x) * zoom + camOffset.x - currentSize * 0.5f;
            float sy = (p.pos.y - camPos.y) * zoom + camOffset.y - currentSize * 0.5f;

            SDL_FRect rect{sx, sy, currentSize, currentSize};
            SDL_SetRenderDrawColor(renderer, r, g, b, a);
            SDL_RenderFillRectF(renderer, &rect);
        }
    }
};

struct Shockwave {
    Vec2 center{0.0f, 0.0f};
    float radius = 0.0f;
    float maxRadius = 140.0f;
    float speed = 380.0f;
    float alpha = 1.0f;
    bool active = false;

    void trigger(Vec2 pos, float maxR = 140.0f, float spd = 380.0f) {
        center = pos;
        radius = 4.0f;
        maxRadius = maxR;
        speed = spd;
        alpha = 1.0f;
        active = true;
    }

    void update(float dt) {
        if (!active) return;
        radius += speed * dt;
        alpha = std::clamp(1.0f - (radius / maxRadius), 0.0f, 1.0f);
        if (radius >= maxRadius) active = false;
    }

    void render(SDL_Renderer* renderer, Vec2 camPos = {0.0f, 0.0f}, Vec2 camOffset = {0.0f, 0.0f}, float zoom = 1.0f) const {
        if (!renderer || !active) return;

        const int segments = 28;
        SDL_SetRenderDrawBlendMode(renderer, SDL_BLENDMODE_BLEND);
        SDL_SetRenderDrawColor(renderer, 180, 240, 255, static_cast<uint8_t>(alpha * 220.0f));

        float cx = (center.x - camPos.x) * zoom + camOffset.x;
        float cy = (center.y - camPos.y) * zoom + camOffset.y;
        float sr = radius * zoom;

        for (int i = 0; i < segments; ++i) {
            float a0 = (6.2831853f * i) / segments;
            float a1 = (6.2831853f * (i + 1)) / segments;
            SDL_RenderDrawLineF(
                renderer,
                cx + std::cos(a0) * sr, cy + std::sin(a0) * sr,
                cx + std::cos(a1) * sr, cy + std::sin(a1) * sr
            );
        }
    }
};

struct EffectManager {
    ParticleSystem particles{768};
    Shockwave wave;

    void spawnHitEffect(Vec2 pos, int count = 28) {
        particles.burst(pos, count, {255, 230, 120, 255}, {255, 60, 40, 0});
        wave.trigger(pos, 110.0f, 340.0f);
    }

    void update(float dt) {
        particles.update(dt);
        wave.update(dt);
    }

    void render(SDL_Renderer* renderer, Vec2 camPos = {0.0f, 0.0f}, Vec2 camOffset = {0.0f, 0.0f}, float zoom = 1.0f) const {
        wave.render(renderer, camPos, camOffset, zoom);
        particles.render(renderer, camPos, camOffset, zoom);
    }
};

} // namespace EngineParticles
#pragma once
#include <SDL2/SDL.h>
#include <vector>
#include <string>
#include <fstream>
#include <sstream>
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace EngineBridge {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Rect {
    float x = 0.0f;
    float y = 0.0f;
    float w = 0.0f;
    float h = 0.0f;
};

struct ConfigData {
    int width = 800;
    int height = 600;
    float targetFps = 60.0f;
    float masterVolume = 1.0f;
    float cameraZoom = 1.0f;
    bool vsync = true;
    bool showDebug = false;
};

struct LogEntry {
    int frame = 0;
    float time = 0.0f;
    std::string tag;
    std::string message;
};

class EventLog {
private:
    std::vector<LogEntry> entries;
    size_t maxEntries = 256;

public:
    void setCapacity(size_t cap) {
        maxEntries = std::max<size_t>(16, cap);
        if (entries.size() > maxEntries) {
            entries.erase(entries.begin(), entries.begin() + (entries.size() - maxEntries));
        }
    }

    void push(int frame, float time, const std::string& tag, const std::string& msg) {
        if (entries.size() >= maxEntries) {
            entries.erase(entries.begin());
        }
        entries.push_back(LogEntry{frame, time, tag, msg});
    }

    void clear() { entries.clear(); }
    const std::vector<LogEntry>& items() const { return entries; }

    bool saveToFile(const std::string& path) const {
        std::ofstream out(path, std::ios::out | std::ios::trunc);
        if (!out.is_open()) return false;
        for (const auto& e : entries) {
            out << "[" << e.frame << "][" << e.time << "s][" << e.tag << "] " << e.message << "\n";
        }
        return true;
    }
};

class ConfigStore {
public:
    ConfigData data;

    bool load(const std::string& path) {
        std::ifstream in(path);
        if (!in.is_open()) return false;
        std::string line;
        while (std::getline(in, line)) {
            auto eq = line.find('=');
            if (eq == std::string::npos) continue;
            std::string key = line.substr(0, eq);
            std::string val = line.substr(eq + 1);
            if (key == "width") data.width = std::stoi(val);
            else if (key == "height") data.height = std::stoi(val);
            else if (key == "targetFps") data.targetFps = std::stof(val);
            else if (key == "masterVolume") data.masterVolume = std::clamp(std::stof(val), 0.0f, 1.0f);
            else if (key == "cameraZoom") data.cameraZoom = std::clamp(std::stof(val), 0.25f, 4.0f);
            else if (key == "vsync") data.vsync = (val == "1" || val == "true");
            else if (key == "showDebug") data.showDebug = (val == "1" || val == "true");
        }
        return true;
    }

    bool save(const std::string& path) const {
        std::ofstream out(path, std::ios::out | std::ios::trunc);
        if (!out.is_open()) return false;
        out << "width=" << data.width << "\n";
        out << "height=" << data.height << "\n";
        out << "targetFps=" << data.targetFps << "\n";
        out << "masterVolume=" << data.masterVolume << "\n";
        out << "cameraZoom=" << data.cameraZoom << "\n";
        out << "vsync=" << (data.vsync ? 1 : 0) << "\n";
        out << "showDebug=" << (data.showDebug ? 1 : 0) << "\n";
        return true;
    }
};

struct FramePacer {
    Uint64 freq = 1;
    Uint64 lastCounter = 0;
    float elapsed = 0.0f;
    float dt = 0.016f;
    int frameCount = 0;
    float fpsAccum = 0.0f;
    int fpsFrames = 0;
    float currentFps = 60.0f;

    void reset() {
        freq = SDL_GetPerformanceFrequency();
        if (freq == 0) freq = 1;
        lastCounter = SDL_GetPerformanceCounter();
        elapsed = 0.0f;
        dt = 0.016f;
        frameCount = 0;
        fpsAccum = 0.0f;
        fpsFrames = 0;
        currentFps = 60.0f;
    }

    void tick(float maxDt = 0.05f, float targetFps = 0.0f) {
        if (freq == 0) reset();
        Uint64 now = SDL_GetPerformanceCounter();
        dt = static_cast<float>(now - lastCounter) / static_cast<float>(freq);

        if (targetFps > 1.0f) {
            float targetFrameSec = 1.0f / targetFps;
            if (dt < targetFrameSec) {
                Uint32 delayMs = static_cast<Uint32>((targetFrameSec - dt) * 1000.0f);
                if (delayMs > 0 && delayMs < 100) {
                    SDL_Delay(delayMs);
                    now = SDL_GetPerformanceCounter();
                    dt = static_cast<float>(now - lastCounter) / static_cast<float>(freq);
                }
            }
        }

        lastCounter = now;
        dt = std::clamp(dt, 0.0f, maxDt);
        elapsed += dt;
        frameCount++;

        fpsAccum += dt;
        fpsFrames++;
        if (fpsAccum >= 0.5f) {
            currentFps = static_cast<float>(fpsFrames) / fpsAccum;
            fpsAccum = 0.0f;
            fpsFrames = 0;
        }
    }
};

struct VirtualStick {
    Vec2 center{110.0f, 480.0f};
    float radius = 64.0f;
    Vec2 thumb{110.0f, 480.0f};
    Vec2 axis{0.0f, 0.0f};
    bool active = false;
    SDL_FingerID fingerId = 0;

    void setLayout(int viewW, int viewH) {
        radius = std::clamp(std::min(viewW, viewH) * 0.11f, 44.0f, 84.0f);
        center = {radius + 32.0f, static_cast<float>(viewH) - radius - 32.0f};
        if (!active) thumb = center;
    }

    void onDown(float px, float py, SDL_FingerID id = 0) {
        float dx = px - center.x;
        float dy = py - center.y;
        if (dx * dx + dy * dy <= (radius * 1.6f) * (radius * 1.6f)) {
            active = true;
            fingerId = id;
            onMove(px, py, id);
        }
    }

    void onMove(float px, float py, SDL_FingerID id = 0) {
        if (!active || (id != 0 && id != fingerId)) return;
        float dx = px - center.x;
        float dy = py - center.y;
        float dist = std::sqrt(dx * dx + dy * dy);
        if (dist > radius && dist > 0.0001f) {
            dx = (dx / dist) * radius;
            dy = (dy / dist) * radius;
        }
        thumb = {center.x + dx, center.y + dy};
        axis = {dx / radius, dy / radius};
    }

    void onUp(SDL_FingerID id = 0) {
        if (!active) return;
        if (id == 0 || id == fingerId) {
            active = false;
            thumb = center;
            axis = {0.0f, 0.0f};
        }
    }

    void render(SDL_Renderer* r) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);

        const int segs = 24;
        SDL_SetRenderDrawColor(r, 200, 220, 255, 90);
        for (int i = 0; i < segs; ++i) {
            float a0 = (6.2831853f * i) / segs;
            float a1 = (6.2831853f * (i + 1)) / segs;
            SDL_RenderDrawLineF(
                r,
                center.x + std::cos(a0) * radius, center.y + std::sin(a0) * radius,
                center.x + std::cos(a1) * radius, center.y + std::sin(a1) * radius
            );
        }

        float tr = radius * 0.36f;
        SDL_FRect knob{thumb.x - tr, thumb.y - tr, tr * 2.0f, tr * 2.0f};
        SDL_SetRenderDrawColor(r, active ? 0 : 120, active ? 220 : 140, active ? 255 : 180, 190);
        SDL_RenderFillRectF(r, &knob);
    }
};

struct InputState {
    Vec2 moveAxis{0.0f, 0.0f};
    Vec2 aimWorld{0.0f, 0.0f};
    bool fireHeld = false;
    bool firePressed = false;
    bool dashPressed = false;
    bool pausePressed = false;
    VirtualStick stick;

    void beginFrame() {
        firePressed = false;
        dashPressed = false;
        pausePressed = false;
    }

    void handleEvent(const SDL_Event& e, int viewW, int viewH) {
        stick.setLayout(viewW, viewH);

        if (e.type == SDL_FINGERDOWN) {
            float px = e.tfinger.x * viewW;
            float py = e.tfinger.y * viewH;
            stick.onDown(px, py, e.tfinger.fingerId);
            if (!stick.active && px > viewW * 0.5f) {
                fireHeld = true;
                firePressed = true;
            }
        } else if (e.type == SDL_FINGERMOTION) {
            stick.onMove(e.tfinger.x * viewW, e.tfinger.y * viewH, e.tfinger.fingerId);
        } else if (e.type == SDL_FINGERUP) {
            stick.onUp(e.tfinger.fingerId);
            if (!stick.active) fireHeld = false;
        } else if (e.type == SDL_KEYDOWN && !e.key.repeat) {
            if (e.key.keysym.scancode == SDL_SCANCODE_SPACE || e.key.keysym.scancode == SDL_SCANCODE_J) {
                fireHeld = true;
                firePressed = true;
            } else if (e.key.keysym.scancode == SDL_SCANCODE_LSHIFT || e.key.keysym.scancode == SDL_SCANCODE_K) {
                dashPressed = true;
            } else if (e.key.keysym.scancode == SDL_SCANCODE_ESCAPE || e.key.keysym.scancode == SDL_SCANCODE_P) {
                pausePressed = true;
            }
        } else if (e.type == SDL_KEYUP) {
            if (e.key.keysym.scancode == SDL_SCANCODE_SPACE || e.key.keysym.scancode == SDL_SCANCODE_J) {
                fireHeld = false;
            }
        } else if (e.type == SDL_MOUSEBUTTONDOWN && e.button.button == SDL_BUTTON_LEFT) {
            fireHeld = true;
            firePressed = true;
        } else if (e.type == SDL_MOUSEBUTTONUP && e.button.button == SDL_BUTTON_LEFT) {
            fireHeld = false;
        }
    }

    void sampleKeyboard() {
        const Uint8* keys = SDL_GetKeyboardState(nullptr);
        Vec2 kb{0.0f, 0.0f};
        if (keys[SDL_SCANCODE_A] || keys[SDL_SCANCODE_LEFT])  kb.x -= 1.0f;
        if (keys[SDL_SCANCODE_D] || keys[SDL_SCANCODE_RIGHT]) kb.x += 1.0f;
        if (keys[SDL_SCANCODE_W] || keys[SDL_SCANCODE_UP])    kb.y -= 1.0f;
        if (keys[SDL_SCANCODE_S] || keys[SDL_SCANCODE_DOWN])  kb.y += 1.0f;

        if (std::abs(kb.x) > 0.0f || std::abs(kb.y) > 0.0f) {
            float len = std::sqrt(kb.x * kb.x + kb.y * kb.y);
            moveAxis = {kb.x / len, kb.y / len};
        } else {
            moveAxis = stick.axis;
        }
    }
};

struct WaveSpawner {
    float timer = 0.0f;
    float interval = 3.2f;
    int spawnedInWave = 0;
    int waveTarget = 5;
    int waveIndex = 1;
    bool paused = false;

    struct SpawnRequest {
        bool shouldSpawn = false;
        Vec2 pos{0.0f, 0.0f};
        float speed = 130.0f;
    };

    SpawnRequest update(float dt, const Rect& arena, Vec2 playerPos, uint32_t& seed) {
        SpawnRequest req;
        if (paused) return req;

        timer += dt;
        if (timer < interval) return req;
        timer = 0.0f;

        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        float r1 = static_cast<float>(seed & 0xFFFFu) / 65535.0f;

        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        float r2 = static_cast<float>(seed & 0xFFFFu) / 65535.0f;

        int side = static_cast<int>(r1 * 4.0f) % 4;
        if (side == 0)      req.pos = {arena.x + 24.0f, arena.y + r2 * arena.h};
        else if (side == 1) req.pos = {arena.x + arena.w - 48.0f, arena.y + r2 * arena.h};
        else if (side == 2) req.pos = {arena.x + r2 * arena.w, arena.y + 24.0f};
        else                req.pos = {arena.x + r2 * arena.w, arena.y + arena.h - 48.0f};

        float dx = req.pos.x - playerPos.x;
        float dy = req.pos.y - playerPos.y;
        if (dx * dx + dy * dy < 140.0f * 140.0f) {
            req.pos.x = arena.x + arena.w * 0.5f + 220.0f;
        }

        req.shouldSpawn = true;
        req.speed = 115.0f + waveIndex * 18.0f;
        spawnedInWave++;

        if (spawnedInWave >= waveTarget) {
            waveIndex++;
            spawnedInWave = 0;
            waveTarget += 3;
            interval = std::max(1.1f, interval * 0.9f);
        }
        return req;
    }
};

struct ScreenFlash {
    float alpha = 0.0f;
    Uint8 r = 255, g = 70, b = 70;

    void trigger(Uint8 red, Uint8 green, Uint8 blue, float strength = 0.45f) {
        r = red; g = green; b = blue;
        alpha = std::max(alpha, std::clamp(strength, 0.0f, 1.0f));
    }

    void update(float dt) {
        if (alpha > 0.0f) {
            alpha = std::max(0.0f, alpha - dt * 1.8f);
        }
    }

    void render(SDL_Renderer* renderer, int w, int h) const {
        if (!renderer || alpha <= 0.01f) return;
        SDL_SetRenderDrawBlendMode(renderer, SDL_BLENDMODE_BLEND);
        SDL_FRect full{0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h)};
        SDL_SetRenderDrawColor(renderer, r, g, b, static_cast<uint8_t>(alpha * 255.0f));
        SDL_RenderFillRectF(renderer, &full);
    }
};

class GameHost {
public:
    ConfigStore config;
    FramePacer pacer;
    InputState input;
    WaveSpawner spawner;
    ScreenFlash flash;
    EventLog logs;
    uint32_t rngSeed = 0xA5A55A5Au;
    bool paused = false;

    void init(const std::string& cfgPath = "engine.cfg") {
        config.load(cfgPath);
        pacer.reset();
        logs.push(0, 0.0f, "HOST", "Initialized GameHost");
    }

    void togglePause() {
        paused = !paused;
        spawner.paused = paused;
        logs.push(pacer.frameCount, pacer.elapsed, "HOST", paused ? "Paused" : "Resumed");
    }

    void renderPauseOverlay(SDL_Renderer* renderer, int w, int h) const {
        if (!renderer || !paused) return;
        SDL_SetRenderDrawBlendMode(renderer, SDL_BLENDMODE_BLEND);
        SDL_FRect dim{0.0f, 0.0f, static_cast<float>(w), static_cast<float>(h)};
        SDL_SetRenderDrawColor(renderer, 10, 12, 18, 150);
        SDL_RenderFillRectF(renderer, &dim);

        float bw = std::min(220.0f, w * 0.4f);
        SDL_FRect box{w * 0.5f - bw * 0.5f, h * 0.5f - 36.0f, bw, 72.0f};
        SDL_SetRenderDrawColor(renderer, 0, 220, 255, 220);
        SDL_RenderDrawRectF(renderer, &box);
    }

    void renderFpsMeter(SDL_Renderer* renderer) const {
        if (!renderer || !config.data.showDebug) return;
        float ratio = std::clamp(pacer.currentFps / 60.0f, 0.0f, 1.0f);
        SDL_FRect bg{16.0f, 56.0f, 120.0f, 8.0f};
        SDL_SetRenderDrawColor(renderer, 25, 30, 40, 200);
        SDL_RenderFillRectF(renderer, &bg);

        SDL_FRect fg{16.0f, 56.0f, 120.0f * ratio, 8.0f};
        SDL_SetRenderDrawColor(renderer, ratio > 0.75f ? 80 : 255, ratio > 0.75f ? 230 : 120, 90, 230);
        SDL_RenderFillRectF(renderer, &fg);
    }
};

} // namespace EngineBridge
#pragma once
#include <SDL2/SDL.h>
#include <vector>
#include <string>
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace EngineWorld {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Rect {
    float x = 0.0f;
    float y = 0.0f;
    float w = 0.0f;
    float h = 0.0f;
};

struct Color {
    uint8_t r = 255;
    uint8_t g = 255;
    uint8_t b = 255;
    uint8_t a = 255;
};

enum class EntityKind {
    Player,
    Enemy,
    Wall,
    Pickup,
    Projectile
};

struct Entity {
    int id = 0;
    EntityKind kind = EntityKind::Wall;
    Rect bounds{0.0f, 0.0f, 40.0f, 40.0f};
    Vec2 vel{0.0f, 0.0f};
    Color color{200, 200, 200, 255};
    float hp = 100.0f;
    float maxHp = 100.0f;
    float speed = 220.0f;
    float aiTimer = 0.0f;
    float hitFlash = 0.0f;
    bool solid = true;
    bool alive = true;
    bool grounded = false;
};

struct HitInfo {
    bool collided = false;
    Vec2 normal{0.0f, 0.0f};
    float penetration = 0.0f;
};

inline bool overlaps(const Rect& a, const Rect& b) {
    return (a.x < b.x + b.w && a.x + a.w > b.x &&
            a.y < b.y + b.h && a.y + a.h > b.y);
}

inline Vec2 centerOf(const Rect& r) {
    return {r.x + r.w * 0.5f, r.y + r.h * 0.5f};
}

inline HitInfo resolveSolid(Entity& mover, const Rect& wall) {
    HitInfo info;
    if (!overlaps(mover.bounds, wall)) return info;

    float left   = (mover.bounds.x + mover.bounds.w) - wall.x;
    float right  = (wall.x + wall.w) - mover.bounds.x;
    float top    = (mover.bounds.y + mover.bounds.h) - wall.y;
    float bottom = (wall.y + wall.h) - mover.bounds.y;

    float minX = std::min(left, right);
    float minY = std::min(top, bottom);

    info.collided = true;
    if (minX < minY) {
        info.penetration = minX;
        if (left < right) {
            mover.bounds.x -= left;
            info.normal = {-1.0f, 0.0f};
        } else {
            mover.bounds.x += right;
            info.normal = {1.0f, 0.0f};
        }
        mover.vel.x = 0.0f;
    } else {
        info.penetration = minY;
        if (top < bottom) {
            mover.bounds.y -= top;
            info.normal = {0.0f, -1.0f};
            mover.grounded = true;
        } else {
            mover.bounds.y += bottom;
            info.normal = {0.0f, 1.0f};
        }
        mover.vel.y = 0.0f;
    }
    return info;
}

struct TouchButton {
    Rect area{0.0f, 0.0f, 80.0f, 80.0f};
    Color idleColor{60, 70, 95, 160};
    Color activeColor{0, 220, 255, 220};
    bool pressed = false;
    bool justPressed = false;

    void updatePointer(Vec2 pt, bool down) {
        bool inside = (pt.x >= area.x && pt.x <= area.x + area.w &&
                       pt.y >= area.y && pt.y <= area.y + area.h);
        bool nextPressed = down && inside;
        justPressed = (nextPressed && !pressed);
        pressed = nextPressed;
    }

    void render(SDL_Renderer* r) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);
        const Color& c = pressed ? activeColor : idleColor;
        SDL_FRect fr{area.x, area.y, area.w, area.h};
        SDL_SetRenderDrawColor(r, c.r, c.g, c.b, c.a);
        SDL_RenderFillRectF(r, &fr);
        SDL_SetRenderDrawColor(r, 255, 255, 255, 150);
        SDL_RenderDrawRectF(r, &fr);
    }
};

struct HudState {
    int score = 0;
    int coins = 0;
    int wave = 1;
    float comboTimer = 0.0f;

    void addScore(int pts) {
        score += pts;
        comboTimer = 2.5f;
    }

    void update(float dt) {
        if (comboTimer > 0.0f) {
            comboTimer = std::max(0.0f, comboTimer - dt);
        }
    }

    void renderBars(SDL_Renderer* r, const Entity* player, int viewW) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);

        // شريط الصحة
        SDL_FRect bg{16.0f, 32.0f, 200.0f, 16.0f};
        SDL_SetRenderDrawColor(r, 30, 32, 42, 210);
        SDL_RenderFillRectF(r, &bg);

        float ratio = 0.0f;
        if (player && player->maxHp > 0.0f) {
            ratio = std::clamp(player->hp / player->maxHp, 0.0f, 1.0f);
        }
        SDL_FRect hpBar{16.0f, 32.0f, 200.0f * ratio, 16.0f};
        SDL_SetRenderDrawColor(r, 60, 230, 120, 240);
        SDL_RenderFillRectF(r, &hpBar);

        // مؤشر النقاط كشريط علوي
        float scoreFill = std::clamp((score % 500) / 500.0f, 0.0f, 1.0f);
        SDL_FRect sBar{static_cast<float>(viewW) - 176.0f, 32.0f, 160.0f * scoreFill, 10.0f};
        SDL_SetRenderDrawColor(r, 255, 205, 60, 230);
        SDL_RenderFillRectF(r, &sBar);
    }
};

class WorldScene {
private:
    int nextId = 1;

public:
    std::vector<Entity> entities;
    HudState hud;
    float gravity = 0.0f; // 0 للـ Top-Down، أو 900 للمنصات
    Rect worldBounds{0.0f, 0.0f, 2000.0f, 1500.0f};

    struct EventOut {
        bool playerHit = false;
        bool enemyDied = false;
        bool pickupCollected = false;
        Vec2 eventPos{0.0f, 0.0f};
    };

    void clear() {
        entities.clear();
        nextId = 1;
        hud = HudState{};
    }

    int spawn(EntityKind kind, Rect bounds, Color color, float speed = 200.0f, bool solid = true) {
        Entity e;
        e.id = nextId++;
        e.kind = kind;
        e.bounds = bounds;
        e.color = color;
        e.speed = speed;
        e.solid = solid;
        e.hp = (kind == EntityKind::Enemy) ? 40.0f : 100.0f;
        e.maxHp = e.hp;
        entities.push_back(e);
        return e.id;
    }

    Entity* findPlayer() {
        for (auto& e : entities) {
            if (e.alive && e.kind == EntityKind::Player) return &e;
        }
        return nullptr;
    }

    const Entity* findPlayer() const {
        for (const auto& e : entities) {
            if (e.alive && e.kind == EntityKind::Player) return &e;
        }
        return nullptr;
    }

    void spawnProjectile(Vec2 origin, Vec2 dir, float speed = 560.0f) {
        float len = std::sqrt(dir.x * dir.x + dir.y * dir.y);
        if (len <= 0.001f) dir = {1.0f, 0.0f};
        else { dir.x /= len; dir.y /= len; }

        int id = spawn(EntityKind::Projectile, {origin.x - 6.0f, origin.y - 6.0f, 12.0f, 12.0f},
                       {255, 240, 90, 255}, speed, false);
        for (auto& e : entities) {
            if (e.id == id) {
                e.vel = {dir.x * speed, dir.y * speed};
                e.aiTimer = 1.6f; // عمر الطلقة
                break;
            }
        }
    }

    EventOut update(float dt, Vec2 moveInput) {
        EventOut out;
        dt = std::clamp(dt, 0.0f, 0.05f);
        hud.update(dt);

        Entity* player = findPlayer();
        if (player) {
            float len = std::sqrt(moveInput.x * moveInput.x + moveInput.y * moveInput.y);
            if (len > 1.0f) { moveInput.x /= len; moveInput.y /= len; }
            player->vel.x = moveInput.x * player->speed;
            if (gravity <= 0.0f) {
                player->vel.y = moveInput.y * player->speed;
            }
        }

        // تحديث الحركة والذكاء الاصطناعي البسيط
        for (auto& e : entities) {
            if (!e.alive) continue;
            if (e.hitFlash > 0.0f) e.hitFlash = std::max(0.0f, e.hitFlash - dt);

            if (e.kind == EntityKind::Enemy && player) {
                Vec2 pCenter = centerOf(player->bounds);
                Vec2 eCenter = centerOf(e.bounds);
                float dx = pCenter.x - eCenter.x;
                float dy = pCenter.y - eCenter.y;
                float dist = std::sqrt(dx * dx + dy * dy);
                if (dist > 1.0f && dist < 650.0f) {
                    e.vel.x = (dx / dist) * e.speed;
                    if (gravity <= 0.0f) e.vel.y = (dy / dist) * e.speed;
                }
            } else if (e.kind == EntityKind::Projectile) {
                e.aiTimer -= dt;
                if (e.aiTimer <= 0.0f) { e.alive = false; continue; }
            }

            if (gravity > 0.0f && (e.kind == EntityKind::Player || e.kind == EntityKind::Enemy)) {
                e.vel.y += gravity * dt;
            }

            e.grounded = false;
            e.bounds.x += e.vel.x * dt;
            e.bounds.y += e.vel.y * dt;

            // حدود العالم
            e.bounds.x = std::clamp(e.bounds.x, worldBounds.x, worldBounds.x + worldBounds.w - e.bounds.w);
            e.bounds.y = std::clamp(e.bounds.y, worldBounds.y, worldBounds.y + worldBounds.h - e.bounds.h);
        }

        // حل التصادم مع الجدران الصلبة
        for (auto& mover : entities) {
            if (!mover.alive || !mover.solid || mover.kind == EntityKind::Wall) continue;
            for (const auto& wall : entities) {
                if (!wall.alive || !wall.solid || wall.kind != EntityKind::Wall) continue;
                resolveSolid(mover, wall.bounds);
            }
        }

        // تفاعلات الطلقات والالتقاط والضرر
        for (auto& a : entities) {
            if (!a.alive) continue;

            if (a.kind == EntityKind::Projectile) {
                for (auto& b : entities) {
                    if (!b.alive) continue;
                    if (b.kind == EntityKind::Wall && overlaps(a.bounds, b.bounds)) {
                        a.alive = false;
                        out.eventPos = centerOf(a.bounds);
                        break;
                    }
                    if (b.kind == EntityKind::Enemy && overlaps(a.bounds, b.bounds)) {
                        a.alive = false;
                        b.hp -= 20.0f;
                        b.hitFlash = 0.14f;
                        out.eventPos = centerOf(b.bounds);
                        if (b.hp <= 0.0f) {
                            b.alive = false;
                            out.enemyDied = true;
                            hud.addScore(100);
                        }
                        break;
                    }
                }
            } else if (a.kind == EntityKind::Player) {
                for (auto& b : entities) {
                    if (!b.alive || &a == &b) continue;
                    if (!overlaps(a.bounds, b.bounds)) continue;

                    if (b.kind == EntityKind::Pickup) {
                        b.alive = false;
                        hud.coins += 1;
                        hud.addScore(50);
                        out.pickupCollected = true;
                        out.eventPos = centerOf(b.bounds);
                    } else if (b.kind == EntityKind::Enemy && a.hitFlash <= 0.0f) {
                        a.hp -= 10.0f;
                        a.hitFlash = 0.45f;
                        out.playerHit = true;
                        out.eventPos = centerOf(a.bounds);
                        if (a.hp < 0.0f) a.hp = 0.0f;
                    }
                }
            }
        }

        // تنظيف الكائنات الميتة
        entities.erase(
            std::remove_if(entities.begin(), entities.end(), [](const Entity& e) { return !e.alive; }),
            entities.end()
        );

        return out;
    }

    void render(SDL_Renderer* r, Vec2 camPos, Vec2 camOffset, float zoom, int viewW, int viewH) const {
        if (!r) return;
        for (const auto& e : entities) {
            if (!e.alive) continue;
            float sx = (e.bounds.x - camPos.x) * zoom + camOffset.x;
            float sy = (e.bounds.y - camPos.y) * zoom + camOffset.y;
            float sw = e.bounds.w * zoom;
            float sh = e.bounds.h * zoom;

            if (sx + sw < 0 || sy + sh < 0 || sx > viewW || sy > viewH) continue;

            SDL_FRect rect{sx, sy, sw, sh};
            Color col = e.color;
            if (e.hitFlash > 0.0f) col = {255, 255, 255, 255};

            SDL_SetRenderDrawColor(r, col.r, col.g, col.b, col.a);
            SDL_RenderFillRectF(r, &rect);
        }
        hud.renderBars(r, findPlayer(), viewW);
    }
};

} // namespace EngineWorld
#pragma once
#include <SDL2/SDL.h>
#include <vector>
#include <string>
#include <fstream>
#include <cmath>
#include <algorithm>
#include <cstdint>

namespace EngineBridge {

struct Vec2 {
    float x = 0.0f;
    float y = 0.0f;
};

struct Rect {
    float x = 0.0f;
    float y = 0.0f;
    float w = 0.0f;
    float h = 0.0f;
};

struct CooldownSlot {
    std::string name;
    float duration = 0.25f;
    float remaining = 0.0f;

    bool ready() const { return remaining <= 0.0f; }
    void trigger() { remaining = duration; }
    void trigger(float customDuration) {
        duration = std::max(0.0f, customDuration);
        remaining = duration;
    }
    void update(float dt) {
        if (remaining > 0.0f) remaining = std::max(0.0f, remaining - dt);
    }
    float ratio() const {
        if (duration <= 0.0001f) return 1.0f;
        return std::clamp(1.0f - (remaining / duration), 0.0f, 1.0f);
    }
};

class CooldownBank {
private:
    std::vector<CooldownSlot> slots;

public:
    CooldownSlot& getOrCreate(const std::string& name, float defaultDuration = 0.25f) {
        for (auto& s : slots) {
            if (s.name == name) return s;
        }
        slots.push_back(CooldownSlot{name, defaultDuration, 0.0f});
        return slots.back();
    }

    void update(float dt) {
        for (auto& s : slots) s.update(dt);
    }

    bool triggerIfReady(const std::string& name, float defaultDuration = 0.25f) {
        CooldownSlot& s = getOrCreate(name, defaultDuration);
        if (!s.ready()) return false;
        s.trigger();
        return true;
    }
};

struct SaveCheckpoint {
    int slot = 1;
    int wave = 1;
    int score = 0;
    int coins = 0;
    float hp = 100.0f;
    Vec2 playerPos{0.0f, 0.0f};
};

class SaveManager {
public:
    static std::string slotPath(int slot) {
        return "save_slot_" + std::to_string(std::clamp(slot, 1, 5)) + ".sav";
    }

    bool writeSlot(const SaveCheckpoint& cp) const {
        std::ofstream out(slotPath(cp.slot), std::ios::out | std::ios::trunc);
        if (!out.is_open()) return false;
        out << "wave=" << cp.wave << "\n";
        out << "score=" << cp.score << "\n";
        out << "coins=" << cp.coins << "\n";
        out << "hp=" << cp.hp << "\n";
        out << "px=" << cp.playerPos.x << "\n";
        out << "py=" << cp.playerPos.y << "\n";
        return true;
    }

    bool readSlot(int slot, SaveCheckpoint& outCp) const {
        std::ifstream in(slotPath(slot));
        if (!in.is_open()) return false;
        outCp.slot = std::clamp(slot, 1, 5);
        std::string line;
        while (std::getline(in, line)) {
            auto eq = line.find('=');
            if (eq == std::string::npos) continue;
            std::string k = line.substr(0, eq);
            std::string v = line.substr(eq + 1);
            if (k == "wave") outCp.wave = std::stoi(v);
            else if (k == "score") outCp.score = std::stoi(v);
            else if (k == "coins") outCp.coins = std::stoi(v);
            else if (k == "hp") outCp.hp = std::stof(v);
            else if (k == "px") outCp.playerPos.x = std::stof(v);
            else if (k == "py") outCp.playerPos.y = std::stof(v);
        }
        return true;
    }
};

struct SoundCue {
    std::string id;
    float volume = 1.0f;
    Vec2 worldPos{0.0f, 0.0f};
    bool spatial = false;
};

class SoundQueue {
private:
    std::vector<SoundCue> queue;
    size_t maxQueue = 32;

public:
    void push(const std::string& id, float volume = 1.0f) {
        if (queue.size() >= maxQueue) return;
        queue.push_back(SoundCue{id, std::clamp(volume, 0.0f, 1.0f), {0.0f, 0.0f}, false});
    }

    void pushAt(const std::string& id, Vec2 pos, Vec2 listener, float maxDist = 700.0f) {
        if (queue.size() >= maxQueue) return;
        float dx = pos.x - listener.x;
        float dy = pos.y - listener.y;
        float dist = std::sqrt(dx * dx + dy * dy);
        float atten = 1.0f - std::clamp(dist / std::max(1.0f, maxDist), 0.0f, 1.0f);
        if (atten <= 0.02f) return;
        queue.push_back(SoundCue{id, atten, pos, true});
    }

    std::vector<SoundCue> consumeAll() {
        std::vector<SoundCue> out = std::move(queue);
        queue.clear();
        return out;
    }
};

struct SpatialEntry {
    int id = 0;
    Vec2 pos{0.0f, 0.0f};
};

class SpatialIndex {
private:
    float cellSize = 128.0f;
    std::vector<SpatialEntry> entries;

public:
    explicit SpatialIndex(float cell = 128.0f) : cellSize(std::max(16.0f, cell)) {}

    void clear() { entries.clear(); }
    void insert(int id, Vec2 pos) { entries.push_back(SpatialEntry{id, pos}); }

    int findNearest(Vec2 origin, float maxRadius, float* outDistSq = nullptr) const {
        float bestDistSq = maxRadius * maxRadius;
        int bestId = -1;
        for (const auto& e : entries) {
            float dx = e.pos.x - origin.x;
            float dy = e.pos.y - origin.y;
            float d2 = dx * dx + dy * dy;
            if (d2 <= bestDistSq) {
                bestDistSq = d2;
                bestId = e.id;
            }
        }
        if (outDistSq && bestId != -1) *outDistSq = bestDistSq;
        return bestId;
    }
};

struct BridgeExtras {
    CooldownBank cooldowns;
    SaveManager saves;
    SoundQueue sounds;
    SpatialIndex spatial{128.0f};

    void update(float dt) {
        cooldowns.update(dt);
    }
};

} // namespace EngineBridge
struct RemoteDecision {
    Vec2 move{0.0f, 0.0f};
    Vec2 aimDir{1.0f, 0.0f};
    bool wantFire = false;
    bool wantDash = false;
    int lockedTargetId = -1;
};

struct SwipeGesture {
    bool tracking = false;
    SDL_FingerID fingerId = 0;
    Vec2 startPos{0.0f, 0.0f};
    Uint32 startMs = 0;
    float minDistance = 70.0f;
    Uint32 maxDurationMs = 320;

    void onDown(float x, float y, SDL_FingerID id) {
        tracking = true;
        fingerId = id;
        startPos = {x, y};
        startMs = SDL_GetTicks();
    }

    bool onUp(float x, float y, SDL_FingerID id, Vec2& outDir) {
        if (!tracking || id != fingerId) return false;
        tracking = false;

        Uint32 elapsed = SDL_GetTicks() - startMs;
        float dx = x - startPos.x;
        float dy = y - startPos.y;
        float dist = std::sqrt(dx * dx + dy * dy);

        if (elapsed <= maxDurationMs && dist >= minDistance) {
            outDir = {dx / dist, dy / dist};
            return true;
        }
        return false;
    }
};

class SmartRemote {
public:
    bool autoAim = true;
    bool autoMove = false;
    bool autoFire = false;
    float fireRange = 460.0f;
    float keepDistance = 130.0f;
    float edgeMargin = 90.0f;
    Vec2 lastAim{1.0f, 0.0f};
    SwipeGesture swipe;

    void cycleMode() {
        if (!autoAim && !autoMove) {
            autoAim = true;
            autoMove = false;
            autoFire = false;
        } else if (autoAim && !autoMove) {
            autoMove = true;
            autoFire = true;
        } else {
            autoAim = false;
            autoMove = false;
            autoFire = false;
        }
    }

    RemoteDecision compute(
        Vec2 playerPos,
        Vec2 manualMove,
        bool manualFire,
        bool manualDash,
        const SpatialIndex& spatial,
        const Rect& arenaBounds
    ) {
        RemoteDecision out;
        out.move = manualMove;
        out.wantFire = manualFire;
        out.wantDash = manualDash;

        float bestDistSq = 0.0f;
        int nearestId = spatial.findNearest(playerPos, fireRange, &bestDistSq);
        out.lockedTargetId = nearestId;

        if (nearestId != -1) {
            // لو فيه هدف داخل المدى والـ autoAim شغال، بنحدّث الاتجاه تلقائياً
            if (autoAim) {
                float dist = std::sqrt(bestDistSq);
                if (dist > 1.0f) {
                    // بنعتمد آخر اتجاه تصويب لو الإحداثي مش متاح مباشرة هنا
                    out.aimDir = lastAim;
                }
            }
            if (autoFire) out.wantFire = true;
        } else {
            float mLen = std::sqrt(manualMove.x * manualMove.x + manualMove.y * manualMove.y);
            if (mLen > 0.05f) {
                lastAim = {manualMove.x / mLen, manualMove.y / mLen};
            }
            out.aimDir = lastAim;
        }

        if (autoMove) {
            Vec2 smartMove{0.0f, 0.0f};
            if (playerPos.x < arenaBounds.x + edgeMargin) smartMove.x += 1.0f;
            if (playerPos.x > arenaBounds.x + arenaBounds.w - edgeMargin) smartMove.x -= 1.0f;
            if (playerPos.y < arenaBounds.y + edgeMargin) smartMove.y += 1.0f;
            if (playerPos.y > arenaBounds.y + arenaBounds.h - edgeMargin) smartMove.y -= 1.0f;

            float sLen = std::sqrt(smartMove.x * smartMove.x + smartMove.y * smartMove.y);
            if (sLen > 0.01f) {
                out.move = {smartMove.x / sLen, smartMove.y / sLen};
            } else if (nearestId != -1) {
                out.move = {lastAim.x * 0.45f, lastAim.y * 0.45f};
            }
        }

        return out;
    }

    void renderBadge(SDL_Renderer* r, int viewW) const {
        if (!r) return;
        SDL_SetRenderDrawBlendMode(r, SDL_BLENDMODE_BLEND);

        float x = static_cast<float>(viewW) - 176.0f;
        float y = 56.0f;
        SDL_FRect bg{x, y, 160.0f, 22.0f};
        SDL_SetRenderDrawColor(r, 24, 28, 38, 210);
        SDL_RenderFillRectF(r, &bg);

        // لمبة الحالة: أخضر = أوتو كامل، أزرق = تصويب ذكي، رمادي = يدوي
        Uint8 cr = 130, cg = 140, cb = 160;
        if (autoMove && autoAim) { cr = 70; cg = 235; cb = 130; }
        else if (autoAim)         { cr = 0;  cg = 210; cb = 255; }

        SDL_FRect led{x + 8.0f, y + 5.0f, 12.0f, 12.0f};
        SDL_SetRenderDrawColor(r, cr, cg, cb, 255);
        SDL_RenderFillRectF(r, &led);

        // مؤشر مدى التصويب كشريط صغير
        float barW = autoFire ? 112.0f : 56.0f;
        SDL_FRect bar{x + 28.0f, y + 8.0f, barW, 6.0f};
        SDL_SetRenderDrawColor(r, cr, cg, cb, 180);
        SDL_RenderFillRectF(r, &bar);
    }
};
#include <SDL2/SDL.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace EngineCore {

enum class GameState { Start, Playing, GameOver };

struct Vec2 { float x = 0.0f, y = 0.0f; };
struct Rect { float x = 0.0f, y = 0.0f, w = 0.0f, h = 0.0f; };

struct Player {
    Rect rect{380.0f, 280.0f, 36.0f, 36.0f};
    Vec2 vel{0.0f, 0.0f};
    float speed = 260.0f;
    float hp = 100.0f, maxHp = 100.0f;
    float fireCd = 0.0f, dashCd = 0.0f, invuln = 0.0f;
};

struct Enemy {
    Rect rect{0.0f, 0.0f, 30.0f, 30.0f};
    float speed = 130.0f;
    float hp = 40.0f;
    bool alive = true;
};

struct Bullet {
    Rect rect{0.0f, 0.0f, 10.0f, 10.0f};
    Vec2 vel{0.0f, 0.0f};
    float life = 1.4f;
    bool alive = true;
};

struct Particle {
    Vec2 pos, vel;
    float life = 0.0f, maxLife = 0.4f, size = 5.0f;
};

struct Camera {
    Vec2 pos{400.0f, 300.0f};
    float shake = 0.0f;
    float mag = 0.0f;

    void addShake(float d, float m) {
        shake = std::max(shake, d);
        mag = std::max(mag, m);
    }

    void update(Vec2 target, float dt) {
        float t = 1.0f - std::exp(-8.0f * dt);
        pos.x += (target.x - pos.x) * t;
        pos.y += (target.y - pos.y) * t;
        if (shake > 0.0f) shake = std::max(0.0f, shake - dt);
    }

    SDL_FRect toScreen(const Rect& r, int w, int h) const {
        float sx = (shake > 0.0f) ? std::cos(shake * 65.0f) * mag * shake : 0.0f;
        float sy = (shake > 0.0f) ? std::sin(shake * 72.0f) * mag * shake : 0.0f;
        return {r.x - pos.x + w * 0.5f + sx, r.y - pos.y + h * 0.5f + sy, r.w, r.h};
    }
};

struct GameWorld {
    GameState state = GameState::Start;
    Rect arena{0.0f, 0.0f, 1600.0f, 1200.0f};
    Player player;
    Camera cam;
    std::vector<Enemy> enemies;
    std::vector<Bullet> bullets;
    std::vector<Particle> particles;
    float spawnTimer = 0.0f;
    int score = 0;
    bool smartRemote = true;
    uint32_t rng = 0x9E3779B9u;

    float rand01() {
        rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5;
        return static_cast<float>(rng & 0x00FFFFFFu) / 16777216.0f;
    }

    static bool hits(const Rect& a, const Rect& b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    void spawnBurst(Vec2 p, int n) {
        for (int i = 0; i < n; ++i) {
            float a = rand01() * 6.2831853f;
            float spd = 50.0f + rand01() * 210.0f;
            particles.push_back({p, {std::cos(a) * spd, std::sin(a) * spd}, 0.35f, 0.35f, 5.0f});
        }
    }

    void reset() {
        state = GameState::Playing;
        player = Player{};
        player.rect = {arena.w * 0.5f, arena.h * 0.5f, 36.0f, 36.0f};
        cam.pos = {player.rect.x, player.rect.y};
        enemies.clear();
        bullets.clear();
        particles.clear();
        spawnTimer = 0.0f;
        score = 0;
    }

    void spawnEnemy() {
        float x = 40.0f + rand01() * (arena.w - 80.0f);
        float y = 40.0f + rand01() * (arena.h - 80.0f);
        enemies.push_back({{x, y, 30.0f, 30.0f}, 125.0f + (score / 400) * 15.0f, 40.0f, true});
    }

    void fireToward(Vec2 dir) {
        float len = std::sqrt(dir.x * dir.x + dir.y * dir.y);
        if (len < 0.001f) dir = {1.0f, 0.0f};
        else { dir.x /= len; dir.y /= len; }
        float cx = player.rect.x + player.rect.w * 0.5f;
        float cy = player.rect.y + player.rect.h * 0.5f;
        bullets.push_back({{cx - 5.0f, cy - 5.0f, 10.0f, 10.0f}, {dir.x * 580.0f, dir.y * 580.0f}, 1.3f, true});
        player.fireCd = 0.18f;
    }

    void update(float dt, Vec2 moveIn, bool fireIn, bool dashIn) {
        dt = std::clamp(dt, 0.0f, 0.05f);
        if (state != GameState::Playing) return;

        player.fireCd = std::max(0.0f, player.fireCd - dt);
        player.dashCd = std::max(0.0f, player.dashCd - dt);
        player.invuln = std::max(0.0f, player.invuln - dt);

        float len = std::sqrt(moveIn.x * moveIn.x + moveIn.y * moveIn.y);
        if (len > 1.0f) { moveIn.x /= len; moveIn.y /= len; }

        float mult = 1.0f;
        if (dashIn && player.dashCd <= 0.0f) {
            player.dashCd = 0.75f;
            player.invuln = 0.25f;
            mult = 3.2f;
            spawnBurst({player.rect.x + 18.0f, player.rect.y + 18.0f}, 12);
        }

        player.rect.x = std::clamp(player.rect.x + moveIn.x * player.speed * mult * dt, 0.0f, arena.w - player.rect.w);
        player.rect.y = std::clamp(player.rect.y + moveIn.y * player.speed * mult * dt, 0.0f, arena.h - player.rect.h);

        // ريموت ذكي: يصوّب على أقرب عدو لو مفيش تصويب يدوي
        Vec2 aim = (len > 0.05f) ? moveIn : Vec2{1.0f, 0.0f};
        float bestD2 = 460.0f * 460.0f;
        bool hasTarget = false;
        Vec2 pCenter{player.rect.x + 18.0f, player.rect.y + 18.0f};

        for (auto& e : enemies) {
            if (!e.alive) continue;
            Vec2 eCenter{e.rect.x + 15.0f, e.rect.y + 15.0f};
            float dx = eCenter.x - pCenter.x, dy = eCenter.y - pCenter.y;
            float d2 = dx * dx + dy * dy;
            if (smartRemote && d2 < bestD2) { bestD2 = d2; aim = {dx, dy}; hasTarget = true; }

            float d = std::sqrt(std::max(1.0f, d2));
            e.rect.x += (dx / d) * e.speed * dt;
            e.rect.y += (dy / d) * e.speed * dt;

            if (hits(player.rect, e.rect) && player.invuln <= 0.0f) {
                player.hp = std::max(0.0f, player.hp - 15.0f);
                player.invuln = 0.5f;
                cam.addShake(0.25f, 12.0f);
                spawnBurst(pCenter, 16);
                if (player.hp <= 0.0f) state = GameState::GameOver;
            }
        }

        if ((fireIn || (smartRemote && hasTarget)) && player.fireCd <= 0.0f) {
            fireToward(aim);
        }

        for (auto& b : bullets) {
            if (!b.alive) continue;
            b.life -= dt;
            if (b.life <= 0.0f) { b.alive = false; continue; }
            b.rect.x += b.vel.x * dt;
            b.rect.y += b.vel.y * dt;
            for (auto& e : enemies) {
                if (e.alive && hits(b.rect, e.rect)) {
                    b.alive = false;
                    e.hp -= 20.0f;
                    spawnBurst({e.rect.x + 15.0f, e.rect.y + 15.0f}, 8);
                    if (e.hp <= 0.0f) { e.alive = false; score += 100; cam.addShake(0.12f, 5.0f); }
                    break;
                }
            }
        }

        enemies.erase(std::remove_if(enemies.begin(), enemies.end(), [](const Enemy& e){ return !e.alive; }), enemies.end());
        bullets.erase(std::remove_if(bullets.begin(), bullets.end(), [](const Bullet& b){ return !b.alive; }), bullets.end());

        for (auto& pt : particles) {
            pt.life -= dt;
            pt.pos.x += pt.vel.x * dt;
            pt.pos.y += pt.vel.y * dt;
        }
        particles.erase(std::remove_if(particles.begin(), particles.end(), [](const Particle& p){ return p.life <= 0.0f; }), particles.end());

        spawnTimer += dt;
        if (spawnTimer >= 1.5f && enemies.size() < 28) { spawnTimer = 0.0f; spawnEnemy(); }
        cam.update(pCenter, dt);
    }

    void render(SDL_Renderer* r, int w, int h) const {
        SDL_SetRenderDrawColor(r, 16, 20, 28, 255);
        SDL_RenderClear(r);

        SDL_FRect border = cam.toScreen(arena, w, h);
        SDL_SetRenderDrawColor(r, 45, 65, 95, 255);
        SDL_RenderDrawRectF(r, &border);

        for (const auto& e : enemies) {
            SDL_FRect er = cam.toScreen(e.rect, w, h);
            SDL_SetRenderDrawColor(r, 235, 75, 75, 255);
            SDL_RenderFillRectF(r, &er);
        }
        for (const auto& b : bullets) {
            SDL_FRect br = cam.toScreen(b.rect, w, h);
            SDL_SetRenderDrawColor(r, 255, 230, 80, 255);
            SDL_RenderFillRectF(r, &br);
        }
        SDL_FRect pr = cam.toScreen(player.rect, w, h);
        SDL_SetRenderDrawColor(r, player.invuln > 0.0f ? 255 : 0, 220, 255, 255);
        SDL_RenderFillRectF(r, &pr);

        for (const auto& pt : particles) {
            Rect prt{pt.pos.x - pt.size * 0.5f, pt.pos.y - pt.size * 0.5f, pt.size, pt.size};
            SDL_FRect sr = cam.toScreen(prt, w, h);
            SDL_SetRenderDrawColor(r, 255, 160, 50, 255);
            SDL_RenderFillRectF(r, &sr);
        }

        // شريط الصحة + حالة الريموت + شاشة البداية/الخسارة
        SDL_FRect hpBg{16.0f, 16.0f, 200.0f, 14.0f};
        SDL_SetRenderDrawColor(r, 40, 40, 50, 255);
        SDL_RenderFillRectF(r, &hpBg);
        SDL_FRect hpFg{16.0f, 16.0f, 200.0f * (player.hp / player.maxHp), 14.0f};
        SDL_SetRenderDrawColor(r, 70, 230, 120, 255);
        SDL_RenderFillRectF(r, &hpFg);

        SDL_FRect remoteLed{static_cast<float>(w) - 36.0f, 16.0f, 20.0f, 20.0f};
        SDL_SetRenderDrawColor(r, smartRemote ? 0 : 120, smartRemote ? 210 : 120, smartRemote ? 255 : 120, 255);
        SDL_RenderFillRectF(r, &remoteLed);

        if (state != GameState::Playing) {
            SDL_FRect banner{w * 0.5f - 140.0f, h * 0.5f - 45.0f, 280.0f, 90.0f};
            SDL_SetRenderDrawColor(r, state == GameState::Start ? 30 : 160, 50, state == GameState::Start ? 110 : 60, 255);
            SDL_RenderFillRectF(r, &banner);
        }
        SDL_RenderPresent(r);
    }
};

} // namespace EngineCore

int main(int argc, char** argv) {
    (void)argc; (void)argv;
    if (SDL_Init(SDL_INIT_VIDEO) != 0) return 1;

    int w = 960, h = 540;
    SDL_Window* win = SDL_CreateWindow("GameEngine", SDL_WINDOWPOS_CENTERED, SDL_WINDOWPOS_CENTERED, w, h, SDL_WINDOW_RESIZABLE);
    SDL_Renderer* ren = SDL_CreateRenderer(win, -1, SDL_RENDERER_ACCELERATED | SDL_RENDERER_PRESENTVSYNC);

    EngineCore::GameWorld game;
    bool running = true, fireHeld = false, dashTrig = false;
    Uint64 freq = SDL_GetPerformanceFrequency(), last = SDL_GetPerformanceCounter();

    while (running) {
        SDL_Event e;
        while (SDL_PollEvent(&e)) {
            if (e.type == SDL_QUIT) running = false;
            else if (e.type == SDL_WINDOWEVENT && e.window.event == SDL_WINDOWEVENT_SIZE_CHANGED) {
                w = e.window.data1; h = e.window.data2;
            } else if (e.type == SDL_KEYDOWN && !e.key.repeat) {
                if (e.key.keysym.scancode == SDL_SCANCODE_RETURN || e.key.keysym.scancode == SDL_SCANCODE_R) game.reset();
                else if (e.key.keysym.scancode == SDL_SCANCODE_T) game.smartRemote = !game.smartRemote;
                else if (e.key.keysym.scancode == SDL_SCANCODE_LSHIFT) dashTrig = true;
                else if (e.key.keysym.scancode == SDL_SCANCODE_SPACE) fireHeld = true;
            } else if (e.type == SDL_KEYUP && e.key.keysym.scancode == SDL_SCANCODE_SPACE) {
                fireHeld = false;
            } else if (e.type == SDL_FINGERDOWN) {
                if (game.state != EngineCore::GameState::Playing) game.reset();
                else if (e.tfinger.x > 0.5f) fireHeld = true;
            } else if (e.type == SDL_FINGERUP) {
                fireHeld = false;
            }
        }

        const Uint8* ks = SDL_GetKeyboardState(nullptr);
        EngineCore::Vec2 move{(float)(ks[SDL_SCANCODE_D] || ks[SDL_SCANCODE_RIGHT]) - (float)(ks[SDL_SCANCODE_A] || ks[SDL_SCANCODE_LEFT]),
                              (float)(ks[SDL_SCANCODE_S] || ks[SDL_SCANCODE_DOWN]) - (float)(ks[SDL_SCANCODE_W] || ks[SDL_SCANCODE_UP])};

        Uint64 now = SDL_GetPerformanceCounter();
        float dt = static_cast<float>(now - last) / static_cast<float>(freq);
        last = now;

        game.update(dt, move, fireHeld, dashTrig);
        dashTrig = false;
        game.render(ren, w, h);
    }

    SDL_DestroyRenderer(ren);
    SDL_DestroyWindow(win);
    SDL_Quit();
    return 0;
}


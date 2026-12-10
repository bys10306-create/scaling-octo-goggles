# دليل النشر 🚀

هذا الدليل يشرح نشر التطبيق على خادم حقيقي بنطاق وشهادة HTTPS.

## المتطلبات
- خادم VPS (Ubuntu 22+ مثلاً) — 1GB RAM تكفي للبداية
- نطاق (Domain) مثل `taxi.example.com`
- Docker و Docker Compose على الخادم
- حساب مزود SMS (Twilio أو بوابة SMS محلية)

## 1) تجهيز الخادم
```bash
# تثبيت Docker
curl -fsSL https://get.docker.com | sh
# مزامنة الكود
git clone https://github.com/bys10306-create/scaling-octo-goggles.git taxi
cd taxi
```

## 2) متغيرات البيئة
عدّل `docker-compose.yml` أو أنشئ ملف `.env` بجانبه:
```yaml
JWT_SECRET: <سلسلة عشوائية طويلة>
ADMIN_PHONE: "07XXXXXXXXX"
SMS_PROVIDER: twilio          # أو http لبوابة محلية
TWILIO_SID: ...
TWILIO_TOKEN: ...
TWILIO_FROM: "+1..."
```
> ⚠️ `JWT_SECRET` يجب أن يكون سلسلة عشوائية طويلة وسرية.

## 3) التشغيل
```bash
docker compose up -d --build
docker compose exec app node -e "process.chdir('/app/apps/api'); import('./dist/db/seed.js')"
```
التطبيق يعمل على المنفذ `4000` ويخدم الواجهة والـ API معاً.

## 4) HTTPS عبر Caddy (الأسهل)
```bash
apt install -y caddy
```
في `/etc/caddy/Caddyfile`:
```
taxi.example.com {
    reverse_proxy localhost:4000
}
```
```bash
systemctl restart caddy
```
Caddy يحصل على شهادة HTTPS تلقائياً بعد توجيه DNS للنطاق إلى الخادم.

## 5) SMS حقيقي
- **Twilio**: ضع `SMS_PROVIDER=twilio` مع `TWILIO_SID` و`TWILIO_TOKEN` و`TWILIO_FROM`.
- **بوابة محلية**: `SMS_PROVIDER=http` مع `SMS_HTTP_URL` و (اختياري) `SMS_HTTP_TOKEN` — ترسل `POST {"to": "07...", "message": "..."}`.
- عند ضبط مزود حقيقي لن يظهر رمز التحقق في الواجهة إطلاقاً.

## 6) النسخ الاحتياطي (مهم)
قاعدة البيانات والمستندات داخل Volumes:
```bash
docker compose exec app cp /app/apps/api/data/taxi.db /tmp/backup.db
docker cp $(docker compose ps -q app):/tmp/backup.db ./backup-$(date +%F).db
```
أضف الأمر إلى cron يومياً.

## 7) التحديث
```bash
git pull
docker compose up -d --build
```

## تشغيل بدون Docker
```bash
npm install
npm run build
cd apps/api
WEB_DIST=../web/dist JWT_SECRET=... node dist/index.js
```

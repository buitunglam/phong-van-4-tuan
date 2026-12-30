/* Project walkthrough: online music lessons web app (Next.js static export + Amplify + Stripe + Zoom).
   Same rules as portal.js: public page, flows only, no domains, ids or keys. */
const PRJ_MUSIC={
 id:'music',name:'Cloudbox Lesson',
 title:'Cloudbox Lesson',
 stack:['Next.js 12 (static export)','React 17','Redux Toolkit','MUI 5','AWS Amplify v4','Cognito','AppSync','API Gateway','DynamoDB','OpenSearch','Lambda','S3 + CloudFront','MediaConvert (HLS)','Stripe','Zoom API','SendGrid / SES'],
 lede:'Web học nhạc online: khóa video, học 1-1, gói tháng. Học viên mua khóa học video, mua bài nhạc, đặt lịch học 1-1 qua Zoom hoặc đăng ký gói tháng. Giảng viên đăng video và mở lịch. Admin quản lý khóa học, giá và học viên. Ba vai trò dùng ba trang đăng nhập riêng.',
 pitch:{
  vi:'Cloudbox Lesson là nền tảng học nhạc online cho thị trường Nhật với ba vai trò: học viên, giảng viên, admin. Frontend là Next.js xuất ra trang tĩnh. Backend serverless trên AWS dựng bằng Amplify: Cognito, AppSync, DynamoDB, Lambda và API Gateway. Có ba phần kỹ thuật chính. Một là thanh toán Stripe, gồm mua một lần và thuê bao tháng, hỗ trợ thẻ, cửa hàng tiện lợi và chuyển khoản; đơn hàng chỉ được ghi khi webhook có chữ ký hợp lệ báo đã trả tiền. Hai là video: upload lên S3 thì tự chuyển sang HLS bằng MediaConvert, xem bằng signed cookie của CloudFront. Ba là đặt lịch 1-1, tự tạo phòng Zoom và gửi email cho hai bên.',
  en:'Cloudbox Lesson is an online music school for the Japanese market with three roles: student, instructor and admin. The frontend is Next.js exported as a static site. The backend is serverless on AWS and set up with Amplify: Cognito, AppSync, DynamoDB, Lambda and API Gateway. There are three main technical parts. First, Stripe payments, both one-time and monthly subscriptions, by card, convenience store or bank transfer. A purchase is recorded only when a signed webhook says it has been paid. Second, video: an upload to S3 is converted to HLS by MediaConvert and played with CloudFront signed cookies. Third, one-to-one booking, which creates a Zoom meeting and emails both people.'},
 arch:`Trình duyệt (Next.js tĩnh trên Amplify Hosting)
  |-- Cognito User Pool --trigger--> Lambda PostConfirmation (thêm nhóm, tạo Student)
  |-- Cognito Identity Pool: khách chưa đăng nhập cũng có quyền IAM giới hạn
  |-- AppSync --> DynamoDB --stream--> OpenSearch (tìm kiếm)
  |          '--> Lambda (đặt lịch Zoom, thuê bao Stripe...)
  |-- API Gateway --> Lambda orderPayment, signedUrl, signedCookie
  '-- upload video --> S3 --trigger--> Lambda --> MediaConvert --> S3 (HLS) --> CloudFront

Stripe --webhook--> API Gateway --> Lambda stripeWebhook --> AppSync/DynamoDB, email
Zoom  <--OAuth----- Lambda bookInstructor
SSM Parameter Store: key Stripe, Zoom, SendGrid, private key của CloudFront`,
 funcs:[
 {g:'Nền tảng và cấu hình',t:'Cấu hình Amplify: hai loại API và chế độ khách',
  s:'Khác Grands Portal ở ba điểm: có thêm API Gateway, cho khách chưa đăng nhập đọc dữ liệu công khai, và build ra trang tĩnh.',
  flow:[
   ['FE','<code>Amplify.configure(awsExports)</code> như thường. File config có thêm danh sách REST API theo tên.'],
   ['AppSync','Dùng cho dữ liệu: CRUD, tìm kiếm, subscription.'],
   ['API Gateway','Dùng khi cần HTTP thật: webhook của Stripe, set cookie cho CloudFront, link thanh toán. FE gọi bằng <code>API.post("orderPayment", "/path", { body })</code>.'],
   ['Cognito','Identity Pool bật guest. Trang danh sách khóa học dùng quyền IAM của khách để query dữ liệu công khai.'],
   ['Build','<code>next build && next export</code> ra thư mục <code>out</code>, chỉ có HTML, JS, CSS. Không có server Next.js, nên không dùng được API routes hay <code>getServerSideProps</code>.']],
  cfg:[['Ký request','<code>API.post</code> tự ký SigV4 bằng quyền tạm từ Identity Pool; API Gateway bật auth <code>AWS_IAM</code>'],['Webhook','Endpoint nhận webhook không ký IAM được, vì bên gọi là Stripe. Nó được bảo vệ bằng chữ ký Stripe'],['Build env','<code>amplify.yml</code> ghi các biến <code>NEXT_PUBLIC_…</code> ra <code>.env</code> trước khi build']],
  code:`// GraphQL công khai cho khách chưa đăng nhập
await API.graphql({ query: listCourses, authMode: 'AWS_IAM' });

// REST qua API Gateway
const res = await API.post('orderPayment', '/orderPayment', {
  body: { productType, productId } });
window.location.href = res.url;      // trang thanh toán của Stripe`,
  files:['src/aws-exports.js','amplify/backend/api/','amplify.yml'],
  say:'Câu hay bị hỏi: khi nào GraphQL, khi nào REST. Trả lời: dữ liệu của app đi AppSync; thứ cần header, cookie hoặc bên ngoài gọi vào thì đi API Gateway.'},

 {g:'Tài khoản và đăng nhập',t:'Đăng ký (sign up) có mã xác nhận',
  s:'Cognito tạo user và gửi mã 6 số. Xác nhận xong, trigger PostConfirmation thêm nhóm và tạo hồ sơ học viên trong DynamoDB.',
  flow:[
   ['FE','Trang <code>/register</code> gọi <code>Auth.signUp({username, password, attributes})</code>.'],
   ['Cognito','Tạo user trạng thái <code>UNCONFIRMED</code>, gửi email có mã.'],
   ['FE','Trang <code>/register/verify-code</code> gọi <code>Auth.confirmSignUp(email, code)</code>.'],
   ['Cognito','Đổi sang <code>CONFIRMED</code> và gọi trigger <b>PostConfirmation</b>.'],
   ['Lambda','Lấy nhóm học viên, chưa có thì tạo. <code>adminAddUserToGroup</code>.'],
   ['DynamoDB','Qua AppSync: <code>createStudent</code> với <b>id = sub</b> của Cognito. Từ nay hồ sơ và tài khoản dùng chung khóa.'],
   ['FE','Đăng nhập. Nếu trước đó học viên đang mua dở khóa học thì tiếp tục mua (xem mục đăng nhập).']],
  cfg:[['Khai báo trigger','<code>amplify update auth</code> bật PostConfirmation, chọn mẫu “add user to group”; tên nhóm nằm ở biến môi trường <code>GROUP</code>'],['Lưu ý','PostConfirmation cũng chạy khi người dùng xác nhận quên mật khẩu, nên cần kiểm <code>event.triggerSource</code>'],['Thời gian','Trigger đồng bộ của Cognito phải trả lời trong 5 giây, nếu không sẽ bị thử lại. Code phải chịu được việc chạy hai lần']],
  code:`exports.handler = async (event) => {
  const { userPoolId, userName, request } = event;
  await cognito.adminAddUserToGroup({
    UserPoolId: userPoolId, Username: userName, GroupName: process.env.GROUP,
  }).promise();

  await appSyncRequest(createStudent, { input: {
    id: request.userAttributes.sub,
    email: request.userAttributes.email,
  }});
  return event;              // bắt buộc trả lại event cho Cognito
};`,
  files:['src/pages/register/','src/components/authentication/','amplify/backend/function/…PostConfirmation/src/add-to-group.js'],
  say:'Vì sao tạo Student ở trigger mà không ở FE? Vì FE có thể đóng tab giữa chừng. Trigger bảo đảm cứ xác nhận xong là có hồ sơ.'},

 {g:'Tài khoản và đăng nhập',t:'Đăng nhập theo ba vai trò và tiếp tục mua hàng dở',
  s:'Cùng một User Pool, ba trang login. Nhóm trong token quyết định được vào khu vực nào.',
  flow:[
   ['FE','Học viên, giảng viên, admin có trang login riêng, đều gọi <code>Auth.signIn</code>.'],
   ['Cognito','Trả token có claim <code>cognito:groups</code>: Students, Instructors hoặc Admins.'],
   ['FE','Kiểm nhóm có khớp trang login không, lấy hồ sơ từ bảng Student hoặc Instructor, lưu vào context.'],
   ['FE','Nếu localStorage có thông tin khóa học đang mua dở (lưu trước khi bị bắt đăng nhập), gọi luôn <code>orderPayment</code> và chuyển sang Stripe.'],
   ['FE','<code>AuthGuard</code> nhận prop <code>role</code>; sai vai trò thì chuyển sang trang phù hợp.']],
  cfg:[['Quyền phía server','Rule <code>@auth</code> theo nhóm trong schema; Lambda đọc nhóm từ identity của request']],
  files:['src/components/authentication/amplify-login-student.js','src/contexts/','src/components/authentication/auth-guard.js'],
  say:'Giữ lại ý định mua hàng qua bước đăng nhập là chi tiết UX dễ gây ấn tượng, vì giảm rơi rụng ở bước thanh toán.'},

 {g:'Tài khoản và đăng nhập',t:'Đặt lại mật khẩu và tự đăng xuất khi tài khoản bị xóa',
  s:'Link reset dùng một lần. Admin xóa học viên thì mọi tab đang mở của học viên đó tự đăng xuất.',
  flow:[
   ['Lambda','Tạo bản ghi reset tạm có hạn, gửi link bằng SES, mẫu email theo vai trò.'],
   ['Lambda','<code>settingCognitoPassword</code> kiểm hạn và cờ đã dùng, gọi <code>adminSetUserPassword</code>, rồi đặt <code>delete_flag = 1</code> để link không dùng lại được.'],
   ['FE','Hook <code>use-detect-student-deleted.js</code> subscribe <code>onUpdateStudent</code>. Khi nhận <code>delete_flag = 1</code> thì gọi <code>logout()</code>.'],
   ['FE','Khi mở lại app, <code>initialize()</code> cũng kiểm cờ này để chặn phiên cũ.']],
  files:['src/hooks/use-detect-student-deleted.js','amplify/backend/function/settingCognitoPassword/','src/pages/passwordresetting/'],
  say:'JWT vẫn hợp lệ tới khi hết hạn dù tài khoản đã khóa. Subscription xử lý phần giao diện; phần server vẫn phải kiểm cờ hoặc gọi <code>adminUserGlobalSignOut</code>.'},

 {g:'Thanh toán Stripe',t:'Mua một lần: tạo phiên Checkout',
  s:'Lambda tạo giá và khách hàng trên Stripe nếu chưa có, tạo Checkout Session, trả link cho FE. Chưa ghi đơn hàng ở bước này.',
  flow:[
   ['FE','Bấm mua, gọi <code>API.post("orderPayment", …)</code>.'],
   ['Lambda','Xác định người mua từ danh tính Cognito của request, đối chiếu với học viên trong body.'],
   ['SSM','Đọc secret key của Stripe.'],
   ['Stripe','Tìm Price theo metadata sản phẩm. Chưa có thì tạo; giá đã đổi thì tạo Price mới và tắt cái cũ, vì <b>số tiền của Price không sửa được</b>.'],
   ['Stripe','Tìm hoặc tạo Customer. Id được lưu ở bảng <code>StripeCustomer</code>.'],
   ['Stripe','<code>checkout.sessions.create</code>, mode <code>payment</code>: thẻ, konbini (trả ở cửa hàng tiện lợi), chuyển khoản. <b>Metadata</b> mang id học viên, loại và id sản phẩm.'],
   ['FE','Chuyển sang <code>session.url</code>. Link cũng được gửi qua email để trả sau.']],
  cfg:[['Metadata','Là sợi dây nối giao dịch Stripe với dữ liệu của mình. Webhook chỉ đọc lại metadata này'],['Vì sao dùng Checkout','Số thẻ không đi qua server của mình, giảm phạm vi PCI DSS; konbini và chuyển khoản có sẵn']],
  code:`const session = await stripe.checkout.sessions.create({
  mode: 'payment',
  customer: customerId,
  line_items: [{ price: priceId, quantity: 1 }],
  payment_method_types: ['card', 'konbini', 'customer_balance'],
  payment_method_options: { customer_balance: {
    funding_type: 'bank_transfer', bank_transfer: { type: 'jp_bank_transfer' } } },
  metadata: { studentId, productType, productId },
  success_url, cancel_url,
});
return { statusCode: 200, body: JSON.stringify({ url: session.url }) };`,
  files:['amplify/backend/function/orderPayment/src/','amplify/backend/api/orderPayment/'],
  say:'Nhấn mạnh: quay về <code>success_url</code> <b>không</b> có nghĩa là đã trả tiền, nhất là konbini và chuyển khoản. Chỉ webhook mới xác nhận.'},

 {g:'Thanh toán Stripe',t:'Webhook: xác nhận đã trả tiền và ghi đơn hàng',
  s:'Stripe gọi vào API Gateway. Lambda kiểm chữ ký, chống xử lý trùng, ghi đơn mua và gửi email.',
  flow:[
   ['Stripe','Gửi sự kiện <code>checkout.session.completed</code>, <code>async_payment_succeeded</code> hoặc <code>invoice.payment_succeeded</code>.'],
   ['Lambda','<code>stripe.webhooks.constructEvent(rawBody, signature, endpointSecret)</code>. Sai chữ ký thì trả 400.'],
   ['Lambda','<code>payment_status</code> chưa phải <code>paid</code> thì bỏ qua: konbini và chuyển khoản sẽ có sự kiện <code>async_payment_succeeded</code> sau.'],
   ['Lambda','Kiểm đơn đã tồn tại với id sự kiện này chưa. Có rồi thì trả 200 luôn, vì Stripe có thể gửi lại.'],
   ['DynamoDB','Đọc metadata, ghi <code>CoursePurchase</code> hoặc <code>LessonPurchase</code>.'],
   ['Lambda','Gửi email: khóa video kèm file tài liệu qua SendGrid, bài học 1-1 qua SES.'],
   ['Lambda','Trả 200. Mã khác 2xx làm Stripe gửi lại, tối đa khoảng 3 ngày ở môi trường live.']],
  cfg:[['Raw body','Chữ ký tính trên body nguyên gốc. <code>JSON.parse</code> rồi stringify lại sẽ làm sai chữ ký'],['Endpoint secret','Mỗi endpoint webhook trên Stripe Dashboard có secret riêng, lưu ở SSM']],
  code:`const evt = stripe.webhooks.constructEvent(
  event.body, event.headers['Stripe-Signature'], endpointSecret);

const s = evt.data.object;
if (s.payment_status !== 'paid') return ok();     // konbini: chờ sự kiện sau

// cải tiến: chống trùng bằng ghi có điều kiện, nguyên tử, không cần scan
try {
  await ddb.put({ TableName: 'ProcessedEvent', Item: { id: evt.id },
    ConditionExpression: 'attribute_not_exists(id)' }).promise();
} catch (e) {
  if (e.code === 'ConditionalCheckFailedException') return ok();
  throw e;
}
await createPurchase(s.metadata);`,
  files:['amplify/backend/function/stripeWebhook/src/index.js','amplify/backend/function/stripeWebhook/src/flow-subscription.js'],
  say:'Ba từ khóa của webhook: <b>chữ ký, idempotency, trả 200 nhanh</b>. Code hiện tìm đơn trùng bằng scan; mình sẽ đổi sang GSI có sẵn hoặc conditional write như trên. Conditional write đánh dấu trước nên nếu bước ghi đơn lỗi phải gỡ dấu, hoặc gộp cả hai vào <code>transactWrite</code>.'},

 {g:'Thanh toán Stripe',t:'Thuê bao học 1-1 theo tháng',
  s:'Hai đường: thẻ đi qua Checkout; chuyển khoản tạo subscription gửi hóa đơn. Trạng thái luôn đi theo webhook.',
  flow:[
   ['FE','Chọn gói và cách trả, gọi mutation <code>createSubscription</code>.'],
   ['Stripe','<b>Thẻ</b>: Checkout mode <code>subscription</code>, metadata chứa id học viên và giá.'],
   ['Stripe','<b>Chuyển khoản</b>: <code>subscriptions.create</code> với <code>collection_method: send_invoice</code>, hạn 30 ngày; <code>finalizeInvoice</code> để lấy trang hóa đơn. Ghi bản ghi trạng thái <code>incomplete</code>.'],
   ['Lambda','Webhook <code>invoice.payment_succeeded</code>: cập nhật bản ghi sang <code>complete</code>, hoặc tạo mới.'],
   ['Lambda','Webhook <code>customer.subscription.deleted</code> (<code>stripeSubWebhook</code>): xóa bản ghi, học viên mất quyền.'],
   ['FE','Học viên đổi thẻ, hủy gói trong <b>Customer Portal</b> của Stripe, mở bằng <code>createStripeCustomerPortal</code>.'],
   ['Lambda','Admin đổi giá: <code>createStripeProduct</code> tạo Price mới, chuyển các subscription sang giá mới với <code>proration_behavior: none</code>, tắt giá cũ.']],
  cfg:[['Proration none','Không tính bù chênh lệch giữa kỳ, giá mới áp dụng từ kỳ sau'],['Gia hạn','Không cần cron: Stripe tự thu tiền mỗi tháng rồi gọi webhook']],
  files:['amplify/backend/function/createSubscription/','…/stripeSubWebhook/','…/createStripeProduct/','…/createStripeCustomerPortal/','src/components/student/lesson1on1/dialog-confirm-subscription.js'],
  say:'Nếu bị hỏi “cron đâu?”: dự án này không có cron. Nó chạy theo sự kiện: webhook Stripe, trigger S3, trigger Cognito.'},

 {g:'Đặt lịch và Zoom',t:'Đặt lịch học 1-1 và tạo phòng Zoom',
  s:'Lambda kiểm lịch trống của giảng viên, tạo meeting bằng Zoom API, lưu lịch, gửi link cho hai bên.',
  flow:[
   ['FE','Hiện lịch: giờ giảng viên mở, trừ các khung đã đặt lấy từ <code>getPublicLessonScheduleByInstructor</code>.'],
   ['Lambda','<code>bookInstructor</code> kiểm bài học tồn tại, giờ nằm trong lịch mở và không đè lên buổi 60 phút khác.'],
   ['Zoom','OAuth kiểu <b>Server-to-Server</b>: POST token với <code>grant_type=account_credentials</code>, header Basic từ client id và secret. Token sống 1 giờ.'],
   ['Zoom','POST <code>/v2/users/{id}/meetings</code>, nhận <code>join_url</code> và <code>start_url</code>.'],
   ['DynamoDB','Tạo <code>LessonPurchase</code> và <code>LessonSchedule</code>. Trường <code>owner</code> chứa cả học viên và giảng viên để cả hai cùng đọc được theo <code>@auth</code>.'],
   ['SES','Học viên nhận <code>join_url</code>, giảng viên nhận <code>start_url</code>.']],
  cfg:[['start_url','Cho phép vào phòng với quyền chủ phòng, chỉ gửi cho giảng viên'],['Múi giờ','Lưu ISO UTC, hiển thị theo giờ Nhật, truyền <code>timezone</code> cho Zoom']],
  code:`const { data } = await axios.post('https://zoom.us/oauth/token', null, {
  params: { grant_type: 'account_credentials', account_id },
  auth: { username: clientId, password: clientSecret } });

const meeting = await axios.post('https://api.zoom.us/v2/users/' + hostId + '/meetings',
  { topic, type: 2, start_time, duration: 60, timezone: 'Asia/Tokyo' },
  { headers: { Authorization: 'Bearer ' + data.access_token } });`,
  files:['amplify/backend/function/bookInstructor/src/','src/hooks/use-instructor-book-lesson-schedule.js','src/pages/book-lesson/'],
  say:'Điểm yếu cần tự nêu: hai người đặt cùng lúc đều qua được bước kiểm tra. Sửa bằng khóa duy nhất <code>instructorId#startTime</code> và ghi có điều kiện trước khi gọi Zoom.'},

 {g:'Video và nội dung',t:'Upload video và tự chuyển sang HLS',
  s:'Upload lên S3 kích hoạt Lambda, Lambda tạo job MediaConvert. File HLS ra S3 lại kích hoạt Lambda để cập nhật đường dẫn.',
  flow:[
   ['FE','Giảng viên upload mp4 bằng <code>Storage.put</code>, level <code>protected</code>, có thanh tiến độ. File lớn được chia phần tự động (multipart).'],
   ['S3','Sự kiện <code>ObjectCreated</code> gọi <code>s3Trigger</code>.'],
   ['MediaConvert','Tạo job: video H.264 QVBR, audio AAC, cắt đoạn 10 giây, nhiều mức chất lượng (ABR), xuất ra thư mục <code>converted/</code>.'],
   ['S3','File <code>.m3u8</code> xuất hiện, trigger chạy lần hai.'],
   ['DynamoDB','Lambda cập nhật đường dẫn video của Movie hoặc MovieCourse sang bản HLS.']],
  cfg:[['Chống vòng lặp','Đầu ra nằm cùng bucket nên Lambda phải phân biệt theo đuôi file và thư mục, nếu không sẽ tự kích hoạt mãi'],['IAM','Lambda cần <code>mediaconvert:CreateJob</code> và <code>iam:PassRole</code> cho role để MediaConvert đọc/ghi S3']],
  files:['amplify/backend/function/s3Trigger/src/','src/hooks/use-movie-func.js','amplify/backend/storage/'],
  say:'Vì sao HLS: tự đổi chất lượng theo mạng, tua không cần tải hết file, và bảo vệ được từng đoạn bằng signed cookie.'},

 {g:'Video và nội dung',t:'Xem video có bảo vệ: signed cookie và signed URL',
  s:'File để private. HLS dùng signed cookie vì một video có hàng trăm đoạn; file nhạc lẻ dùng signed URL.',
  flow:[
   ['FE','Mở bài học, gọi API <code>signedCookie</code> (video) hoặc <code>signedUrl</code> (nhạc).'],
   ['Lambda','Lấy id và nhóm người dùng từ <code>requestContext.identity</code>, kiểm file được yêu cầu khớp với dữ liệu trong DynamoDB.'],
   ['SSM','Đọc private key của CloudFront.'],
   ['Lambda','Ký policy cho cả thư mục (<code>…/*</code>), giới hạn theo IP và hạn 2 ngày. Trả về 3 cookie: <code>CloudFront-Policy</code>, <code>CloudFront-Signature</code>, <code>CloudFront-Key-Pair-Id</code>.'],
   ['CloudFront','Player tải <code>.m3u8</code> và từng đoạn <code>.ts</code> kèm cookie. CloudFront kiểm chữ ký bằng public key trong key group.']],
  cfg:[['Tên miền','Cookie chỉ được gửi nếu web và CDN chung tên miền gốc, ví dụ <code>app.example.com</code> và <code>cdn.example.com</code>, cookie đặt cho <code>.example.com</code>'],['CORS','CDN phải trả <code>Access-Control-Allow-Credentials: true</code> và origin cụ thể; player bật <code>withCredentials</code>'],['Bucket','Chặn truy cập trực tiếp, chỉ CloudFront đọc được']],
  files:['amplify/backend/function/getSignedCookie/src/','amplify/backend/function/getSignedUrl/src/','src/components/ (react-player)'],
  say:'Một câu là đủ: <b>signed URL cho một file, signed cookie cho nhiều file</b>. Signed cookie chặn chia sẻ link, không chặn quay màn hình; muốn chặt hơn thì cần DRM.'},

 {g:'Video và nội dung',t:'Tìm kiếm khóa học và học viên',
  s:'DynamoDB không tìm kiếm chuỗi con tốt, nên các model cần tìm được đẩy sang OpenSearch.',
  flow:[
   ['Schema','Thêm <code>@searchable</code> vào Student, MovieCourse, LessonMusic, Course, LessonCourse.'],
   ['DynamoDB','Mỗi thay đổi đi ra DynamoDB Stream.'],
   ['Lambda','Hàm do Amplify sinh đọc stream, ghi vào OpenSearch.'],
   ['FE','Gọi <code>searchMovieCourses(filter, sort, limit, nextToken)</code>, có lọc, sắp xếp và tổng số kết quả.']],
  cfg:[['Trễ','Dữ liệu tới OpenSearch sau khoảng một giây. Vừa tạo xong mà tìm ngay có thể chưa thấy'],['Chi phí','OpenSearch là cụm chạy liên tục, phần không serverless của hệ thống. Dữ liệu ít thì nên cân nhắc lọc bằng GSI']],
  files:['amplify/backend/api/…/schema.graphql','src/hooks/use-courses.js','src/hooks/use-lesson-musics.js'],
  say:'Nêu được cả độ trễ và chi phí là đủ thấy bạn hiểu, không chỉ dùng directive.'}
 ],
 qa:[
  ['Người dùng trả tiền xong nhưng đóng trình duyệt, đơn hàng có mất không?','Không. Đơn được ghi từ webhook server tới server, không phụ thuộc trang success. Nếu Lambda lỗi, Stripe gửi lại nhiều lần. Trang success chỉ hiển thị.','If a user pays and closes the browser, is the order lost?','No. The order is written by the server-to-server webhook, not by the success page. If the Lambda fails, Stripe retries. The success page is only for display.'],
  ['Làm sao tránh ghi trùng đơn khi webhook gửi lại?','Lưu id sự kiện và ghi có điều kiện <code>attribute_not_exists</code>. Kiểm rồi mới ghi vẫn có khe hở khi hai lần gọi tới cùng lúc, nên phải để database quyết định.','How do you avoid duplicate orders when a webhook is retried?','Store the event id with a conditional write, attribute_not_exists. Checking first and then writing still leaves a gap when two calls arrive together, so the database has to decide.'],
  ['Konbini khác thẻ ở điểm nào trong code?','Thẻ xong ngay: <code>checkout.session.completed</code> đã có <code>payment_status = paid</code>. Konbini và chuyển khoản thì sự kiện đó đến khi chưa trả tiền; tiền về mới có <code>checkout.session.async_payment_succeeded</code>. Vì vậy phải kiểm trạng thái và xử lý cả hai sự kiện.','How is convenience store payment different from card in the code?','A card is paid at once, so checkout.session.completed already has payment_status paid. For convenience store and bank transfer that event arrives before the money does, and checkout.session.async_payment_succeeded comes later. So you check the status and handle both events.'],
  ['Vì sao dùng static export mà không SSR?','Dữ liệu cá nhân đều lấy ở client sau đăng nhập, host tĩnh rẻ và không phải chạy server Node. Đánh đổi: trang khóa học lấy dữ liệu ở client nên SEO và link preview yếu; nếu SEO quan trọng mình sẽ dùng ISR cho các trang công khai.','Why static export rather than SSR?','Personal data is fetched on the client after sign-in, and static hosting is cheap with no Node server to run. The cost is weaker SEO and link previews on course pages, because their data loads on the client. If SEO mattered more I would use ISR for the public pages.'],
  ['Hai học viên đặt cùng một giờ thì sao?','Hiện tại có bước kiểm tra nhưng không có khóa, nên vẫn có khe hở. Cách sửa: tạo bản ghi giữ chỗ với khóa là giảng viên cộng giờ bắt đầu, ghi có điều kiện; ai ghi được mới gọi Zoom; Zoom lỗi thì gỡ giữ chỗ.','What if two students book the same slot?','There is a check today but no lock, so a gap remains. The fix is a hold record keyed by instructor and start time, written conditionally. Only the winner calls Zoom, and if Zoom fails the hold is released.'],
  ['Vì sao signed cookie phải cùng tên miền với web?','Trình duyệt chỉ gửi cookie tới tên miền đã đặt. API đặt cookie cho tên miền gốc, CDN là subdomain của tên miền đó thì mới nhận được. Khác tên miền gốc thì cookie thành third-party và bị nhiều trình duyệt chặn.','Why must signed cookies share a domain with the site?','The browser sends a cookie only to the domain it was set for. The API sets it on the parent domain, so the CDN must be a subdomain of it. On a different root domain it becomes a third-party cookie, which many browsers block.'],
  ['Chạy local thì test webhook thế nào?','Dùng Stripe CLI: <code>stripe listen --forward-to</code> để chuyển sự kiện về máy hoặc môi trường dev, <code>stripe trigger checkout.session.completed</code> để bắn sự kiện mẫu. Key test và endpoint secret của dev tách khỏi prod.','How do you test webhooks during development?','With the Stripe CLI: stripe listen --forward-to sends events to a local or dev endpoint, and stripe trigger checkout.session.completed fires a sample one. Dev uses test keys and its own endpoint secret, separate from production.']
 ]
};

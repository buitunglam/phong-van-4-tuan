/* Project walkthrough: property management portal (Next.js + Amplify + Salesforce).
   This site is public: describe flows only. Project names are kept as is; no domain, account/pool id, endpoint, key or ARN.
   Function entry: g group, t title, s one-line summary, flow [actor, step], cfg settings, code (escaped by app.js),
   files paths in the real repo, say how to tell it in an interview. */
const PRJ_PORTAL={
 id:'portal',name:'Grands Portal',
 title:'Grands Portal',
 stack:['Next.js 12','React 17','Redux Toolkit','MUI 5','Formik + Yup','AWS Amplify v4','Cognito','AppSync (GraphQL)','DynamoDB','Lambda','S3 + CloudFront','EventBridge','SQS','SendGrid / SES','Salesforce API'],
 lede:'Portal quản lý bất động sản ở Nhật. Người mua nhà đăng nhập để quản lý căn nhà (<b>bukken</b>), phòng, nội thất, thiết bị, ngoại thất, tài liệu và lịch sử sửa chữa. Nhân viên CS gửi thông báo qua email. Dữ liệu gốc của hợp đồng nằm ở Salesforce, nên hệ thống trao đổi dữ liệu với Salesforce theo cả hai chiều.',
 pitch:{
  vi:'Grands Portal là portal cho người mua nhà ở Nhật quản lý thông tin căn nhà của họ. Frontend dùng Next.js và Redux Toolkit. Backend là serverless trên AWS, dựng bằng Amplify: Cognito lo đăng nhập, AppSync là API GraphQL, DynamoDB lưu dữ liệu, S3 với CloudFront lưu ảnh và tài liệu, còn Lambda xử lý nghiệp vụ. Phần đáng nói nhất là tích hợp Salesforce. Khi khách ký hợp đồng, một Lambda tạo tài khoản Cognito và gán căn nhà cho khách. Khi khách thêm nhà, hệ thống tra cứu Salesforce ngay lúc đó bằng SOQL. Mỗi đêm có cron đẩy dữ liệu về Salesforce bằng Bulk API. Ngoài ra còn một cron 5 phút gửi email hàng loạt, tách qua SQS để không bị timeout.',
  en:'Grands Portal is a web portal where home buyers in Japan manage information about their property. The frontend is Next.js with Redux Toolkit. The backend is serverless on AWS and set up with Amplify: Cognito for sign-in, AppSync as the GraphQL API, DynamoDB for data, S3 with CloudFront for images and documents, and Lambda for business logic. The most interesting part is the Salesforce integration. When a customer signs a contract, a Lambda creates the Cognito account and links the property to it. When a customer adds a property, we look it up in Salesforce on demand with SOQL. Every night a cron job pushes data back to Salesforce through the Bulk API. Another job runs every five minutes to send bulk email, and it goes through SQS so one run never has to send everything itself.'},
 arch:`Trình duyệt (Next.js, Amplify JS)
  |-- đăng nhập, token -------> Cognito User Pool --trigger--> Lambda (PostAuthentication, email)
  |-- quyền AWS tạm ----------> Cognito Identity Pool
  |-- GraphQL + JWT ----------> AppSync --resolver tự sinh---> DynamoDB (mỗi @model 1 bảng)
  |                               |-----@function-----------> Lambda (reset mật khẩu, tra Salesforce...)
  |<- subscription (WebSocket) ---|
  |-- upload file ------------> S3 <---- CloudFront <--- đọc ảnh

EventBridge 00:00 JST -----> Lambda uploadToSalesforce --> AppSync (đọc) --> Salesforce Bulk API
EventBridge mỗi 5 phút ----> Lambda scheduleSendMail ----> SQS --> Lambda handleSendMailSQS --> SendGrid
Salesforce ----------------> Lambda salesforce2AWSRegistration --> Cognito + AppSync/DynamoDB
SSM Parameter Store: key Salesforce, key SendGrid (Lambda đọc lúc chạy)`,
 funcs:[
 {g:'Nền tảng và cấu hình',t:'Frontend kết nối với AWS như thế nào (Amplify config)',
  s:'Một file config do Amplify CLI sinh ra, nạp một lần khi app khởi động. Sau đó mọi lệnh Auth, API, Storage đều dùng chung config này.',
  flow:[
   ['Dev','<code>amplify add auth</code>, <code>add api</code>, <code>add storage</code>, <code>add function</code> tạo khai báo trong thư mục <code>amplify/backend</code>.'],
   ['CLI','<code>amplify push</code> biến khai báo thành CloudFormation và tạo tài nguyên thật: User Pool, Identity Pool, AppSync, bảng DynamoDB, bucket, Lambda.'],
   ['CLI','Sau khi push, CLI ghi <code>src/aws-exports.js</code>: region, id User Pool, id web client, id Identity Pool, endpoint AppSync, tên bucket. Đây là định danh công khai, không phải secret.'],
   ['FE','<code>amplify-context.js</code> gọi <code>Amplify.configure(awsExports)</code> một lần, trước khi render các trang.'],
   ['FE','Từ đó <code>Auth.*</code> nói chuyện với Cognito, <code>API.graphql</code> với AppSync, <code>Storage.*</code> với S3. Không cần tự gắn token.']],
  cfg:[['User Pool','Đăng nhập bằng email, mật khẩu tối thiểu 8 ký tự, MFA tắt, refresh token 30 ngày'],['Web client','Không có client secret, vì trình duyệt không giữ được secret'],['AppSync','Auth mặc định: Cognito User Pools. Auth phụ: IAM, dùng cho Lambda và vài query đặc biệt'],['Môi trường','Mỗi env của Amplify (dev, prod) có bộ tài nguyên riêng, tên hàm có hậu tố <code>-dev</code> / <code>-prod</code>']],
  code:`import { Amplify } from 'aws-amplify';
import awsExports from '../aws-exports';

Amplify.configure(awsExports);        // chạy 1 lần ở cấp module

// sau đó dùng ở bất kỳ đâu
await Auth.signIn(email, password);                 // -> Cognito
await API.graphql({ query: getBukken, variables }); // -> AppSync, tự gắn JWT
await Storage.put(key, file, { level: 'public' });  // -> S3, ký bằng quyền tạm`,
  files:['src/aws-exports.js','src/contexts/amplify-context.js','src/pages/_app.js','amplify/backend/'],
  say:'User Pool trả lời “bạn là ai” (JWT). Identity Pool đổi JWT lấy quyền AWS tạm thời để gọi S3. AppSync kiểm JWT rồi mới chạy resolver.'},

 {g:'Tài khoản và đăng nhập',t:'Đăng nhập (login)',
  s:'Cognito xác thực mật khẩu, FE lấy hồ sơ người dùng từ DynamoDB qua AppSync, rồi điều hướng theo nhóm quyền.',
  flow:[
   ['FE','Form Formik + Yup kiểm tra email và mật khẩu, gọi <code>login()</code> trong AuthContext.'],
   ['Cognito','<code>Auth.signIn</code> dùng giao thức <b>SRP</b>: mật khẩu không gửi thẳng lên mạng. Đúng thì trả về ID token, access token, refresh token.'],
   ['FE','Amplify tự lưu token vào localStorage và tự làm mới khi hết hạn.'],
   ['Lambda','Trigger <b>PostAuthentication</b> chạy sau khi đăng nhập thành công, cập nhật <code>last_login_date</code> của User qua AppSync.'],
   ['FE','Đọc nhóm quyền từ claim <code>cognito:groups</code> trong ID token: khách mua nhà, người dùng thường hoặc nhân viên CS (<code>support</code>).'],
   ['AppSync','Query <code>getUser(id)</code>. Khóa chính của bảng User <b>chính là sub/username của Cognito</b>, nên hai bên nối với nhau mà không cần bảng trung gian.'],
   ['FE','Dispatch <code>LOGIN</code> vào reducer rồi điều hướng: chưa có tên thì sang trang nhập hồ sơ, khách mua nhà thì sang trang nhà của họ, còn lại về trang chủ.']],
  cfg:[['Trigger','Khai báo ở <code>LambdaConfig.PostAuthentication</code> của User Pool'],['Quyền của Lambda','Execution role được phép gọi AppSync bằng IAM; endpoint AppSync nằm trong biến môi trường']],
  code:`const login = async (email, password) => {
  const user = await Auth.signIn(email, password);

  if (user.challengeName === 'NEW_PASSWORD_REQUIRED') {
    return startFirstPasswordReset(email);   // xem mục "Lần đầu đăng nhập"
  }
  const groups = user.signInUserSession.idToken.payload['cognito:groups'];
  const { data } = await API.graphql({
    query: getUser, variables: { id: user.username },  // id = Cognito username
  });
  dispatch({ type: 'LOGIN', payload: { user: { ...data.getUser, groups } } });
};`,
  files:['src/components/authentication/amplify-login.js','src/contexts/amplify-context.js','amplify/backend/function/…PostAuthentication/'],
  say:'Kể theo thứ tự: validate → SRP với Cognito → nhận 3 token → trigger ghi last login → đọc group từ ID token → lấy hồ sơ trong DynamoDB bằng sub → điều hướng.'},

 {g:'Tài khoản và đăng nhập',t:'Giữ phiên khi reload, chặn trang và phân quyền',
  s:'Khi tải lại trang, app hỏi Amplify còn phiên không. Các trang riêng tư được bọc bởi AuthGuard. Quyền thật sự được kiểm tra ở AppSync.',
  flow:[
   ['FE','<code>initialize()</code> gọi <code>Auth.currentAuthenticatedUser()</code>. Nếu ID token hết hạn mà refresh token còn, Amplify lấy token mới.'],
   ['FE','Trong lúc chờ, <code>_app.js</code> hiện SplashScreen cho tới khi <code>isInitialized = true</code>, để không nháy sang trang login.'],
   ['FE','<code>AuthGuard</code>: chưa đăng nhập thì chuyển tới <code>/login?returnUrl=…</code>, đăng nhập xong quay lại đúng trang cũ.'],
   ['AppSync','Mỗi model có rule <code>@auth</code>: chủ sở hữu, nhóm, hoặc IAM. Sai quyền thì trả lỗi Unauthorized dù FE có gọi trực tiếp.']],
  code:`type Bukken @model @auth(rules: [
  { allow: groups, groups: ["support"] },        # CS
  { allow: owner, ownerField: "user_id" },       # chủ nhà
  { allow: private, provider: iam }              # Lambda
]) { ... }   # ví dụ rút gọn, rule thật khác nhau theo từng model`,
  files:['src/contexts/amplify-context.js','src/components/authentication/auth-guard.js','amplify/backend/api/…/schema.graphql'],
  say:'AuthGuard chỉ là trải nghiệm người dùng. Bảo mật nằm ở rule @auth trên server.'},

 {g:'Tài khoản và đăng nhập',t:'Tạo tài khoản (sign up): bắt đầu từ Salesforce, không phải từ form',
  s:'Khách không tự đăng ký. Khi có hợp đồng, Lambda nhận email và mã nhà, tạo user Cognito, tạo bản ghi User và gán nhà cho họ.',
  flow:[
   ['Salesforce','Gửi sự kiện gồm email và mã nhà tới Lambda <code>salesforce2AWSRegistration</code>.'],
   ['Lambda','Kiểm tra tham số, tìm nhà theo mã bằng GSI. Không có thì trả 404.'],
   ['Cognito','<code>listUsers</code> theo email. Chưa có thì <code>adminCreateUser</code> (trạng thái buộc đổi mật khẩu) và <code>adminAddUserToGroup</code> vào nhóm khách mua nhà.'],
   ['DynamoDB','Qua AppSync: <code>createUser</code> với id bằng username Cognito, rồi cập nhật <code>Bukken.user_id</code> và <code>user_id</code> của toàn bộ phòng, thiết bị thuộc nhà đó. Chạy song song tối đa 5 request bằng Throttle.'],
   ['Lambda','Trigger <b>CustomEmailSender</b> chạy khi Cognito tạo user: giải mã mật khẩu tạm bằng <b>KMS</b>, gửi email mời bằng SES theo mẫu tiếng Nhật.'],
   ['Người dùng','Nhận email, đăng nhập bằng mật khẩu tạm, bị yêu cầu đặt mật khẩu mới.']],
  cfg:[['CustomEmailSender','Cần một KMS key. Cognito mã hóa mật khẩu tạm bằng key này trước khi đưa cho Lambda'],['Vướng mắc thật','Amplify CLI không quản lý trigger này, nên sau mỗi lần <code>amplify push</code> phải chạy script <code>aws cognito-idp update-user-pool --lambda-config …</code>. Nếu quên, email mời sẽ không gửi'],['Quyền gọi','<code>aws lambda add-permission</code> cho principal <code>cognito-idp.amazonaws.com</code>']],
  code:`const { Users } = await cognito.listUsers({
  UserPoolId, Filter: 'email = "' + email + '"' }).promise();

let username = Users[0] && Users[0].Username;
if (!username) {
  const res = await cognito.adminCreateUser({
    UserPoolId, Username: email,
    UserAttributes: [{ Name: 'email', Value: email },
                     { Name: 'email_verified', Value: 'true' }],
  }).promise();
  username = res.User.Username;
  await cognito.adminAddUserToGroup({ UserPoolId, Username: username, GroupName }).promise();
  await appSyncRequest(createUser, { input: { id: username, email } });
}
await appSyncRequest(updateBukken, { input: { id: bukken.id, user_id: username } });`,
  files:['amplify/backend/function/salesforce2AWSRegistration/src/index.js','amplify/backend/function/sendMailWhenCreateUser/','package.json (push-dev, push-prod)'],
  say:'Đây là luồng tạo tài khoản do hệ thống khởi tạo. Điểm hay để kể: dùng CustomEmailSender + KMS để tự gửi email, và phải bù thêm script vì Amplify CLI không hỗ trợ trigger đó. Repo không chứa phần cấu hình ở phía Salesforce, nên nếu bị hỏi hãy nói rõ bạn phụ trách phần AWS.'},

 {g:'Tài khoản và đăng nhập',t:'Lần đầu đăng nhập: bắt buộc đổi mật khẩu',
  s:'Cognito trả về challenge NEW_PASSWORD_REQUIRED. App không dùng completeNewPassword mà đưa người dùng qua luồng đặt lại mật khẩu riêng.',
  flow:[
   ['Cognito','Đăng nhập bằng mật khẩu tạm, trả về <code>challengeName = NEW_PASSWORD_REQUIRED</code>, chưa cấp token.'],
   ['FE','Gọi <code>createForceResetPassword</code> để mở một phiên đặt lại mật khẩu.'],
   ['Lambda','Tạo bản ghi tạm trong bảng <code>UserTempResetPassword</code>: uuid và <code>ttl</code> 30 phút.'],
   ['FE','Chuyển tới trang <code>/passwordresetting/{id}</code>. Từ đây dùng chung luồng với quên mật khẩu.'],
   ['FE','Đặt xong thì đăng nhập lại bằng mật khẩu mới. Lần này Cognito cấp token bình thường.']],
  files:['src/contexts/amplify-context.js','amplify/backend/function/createForceResetPassword/','src/pages/passwordresetting/'],
  say:'Lý do làm riêng: một màn hình đặt mật khẩu dùng cho cả hai trường hợp, và kiểm soát được nội dung email. Đổi lại phải tự lo hạn dùng và tính một lần của link, trong khi <code>Auth.completeNewPassword</code> có sẵn. Nếu làm lại, mình sẽ ưu tiên hàm có sẵn.'},

 {g:'Tài khoản và đăng nhập',t:'Quên mật khẩu và đổi mật khẩu',
  s:'Link reset tự làm: bản ghi tạm trong DynamoDB, email qua SendGrid, đặt mật khẩu bằng quyền admin của Lambda.',
  flow:[
   ['FE','Nhập email, gọi <code>publishPasswordResetLink(email)</code>.'],
   ['Lambda','Tìm User theo email, tạo bản ghi tạm, đọc key SendGrid từ SSM, gửi email có link chứa id.'],
   ['FE','Mở link, gọi <code>checkLinkValidation(id)</code>. Quá 1800 giây thì báo link hết hạn.'],
   ['Lambda','<code>settingCognitoPassword</code>: tìm lại bản ghi, tự kiểm tra hạn 1800 giây lần nữa ở server, gọi <code>adminSetUserPassword</code> với <code>Permanent: true</code>.'],
   ['FE','Về trang login. Khi đã đăng nhập, đổi mật khẩu trong hồ sơ dùng <code>Auth.changePassword(user, old, new)</code> của Amplify.']],
  cfg:[['TTL','DynamoDB TTL tính bằng <b>giây</b> epoch và xóa trễ, có thể tới vài ngày. Vì vậy code vẫn phải tự so thời gian, không dựa vào việc bản ghi đã bị xóa'],['IAM','Role của Lambda cần <code>cognito-idp:AdminSetUserPassword</code>']],
  code:`const temp = await getUserTempResetPassword(idTemp);
if (!temp) return { statusCode: 404 };
const age = (Date.now() - new Date(temp.createdAt)) / 1000;
if (age >= 1800) return { statusCode: 403 };   // link quá 30 phút

await cognito.adminSetUserPassword({
  UserPoolId, Username: temp.email, Password: password,
  Permanent: true,          // không bắt đổi lại lần nữa
}).promise();`,
  files:['amplify/backend/function/publishPasswordResetLink/','…/checkLinkValidation/','…/settingCognitoPassword/','src/pages/passwordreset/'],
  say:'So sánh được với cách chuẩn: <code>Auth.forgotPassword</code> gửi mã 6 số và <code>forgotPasswordSubmit</code>. Làm riêng khi khách muốn link và mẫu email riêng.'},

 {g:'Dữ liệu',t:'Đọc và ghi DynamoDB từ FE qua AppSync',
  s:'FE không chạm trực tiếp vào DynamoDB. Schema GraphQL sinh ra bảng, index và resolver; FE gọi query/mutation trong custom hook.',
  flow:[
   ['Schema','<code>@model</code> tạo 1 bảng và các thao tác get, list, create, update, delete. <code>@index</code> tạo GSI kèm một query riêng. <code>@hasMany</code>, <code>@belongsTo</code> tạo quan hệ.'],
   ['FE','Trang gọi hook, ví dụ <code>use-bukken-detail.js</code>. Hook chạy <code>API.graphql({query, variables})</code>.'],
   ['AppSync','Kiểm JWT và rule <code>@auth</code>, chạy resolver VTL đọc/ghi thẳng DynamoDB, không qua Lambda.'],
   ['DynamoDB','Trả tối đa 1MB mỗi lần, kèm <code>nextToken</code> nếu còn.'],
   ['FE','Hook gọi đệ quy theo <code>nextToken</code> để gom hết, bỏ bản ghi có <code>delete_flag</code>, đưa vào state.']],
  cfg:[['Sắp theo thời gian','Bảng có field <code>sort = 1</code> cố định làm partition key của GSI, <code>createdAt</code> làm sort key. Nhờ vậy query được “tất cả, mới nhất trước” mà không phải scan'],['Xóa mềm','<code>delete_flag</code>, không xóa thật để còn đồng bộ sang Salesforce']],
  code:`type Bukken @model {
  id: ID! @primaryKey
  bukken_no: String @index(name: "GSI-bukkenNo", queryField: "queryBukkensByBukkenNo")
  user_id: ID!      @index(name: "GSI-userId",   queryField: "queryBukkensByUserId")
  sort: Int!        @index(name: "GSI-sort", sortKeyFields: ["createdAt"],
                           queryField: "queryBukkenBySort")
  createdAt: AWSDateTime!
}

const fetchAll = async (nextToken, acc = []) => {
  const { data } = await API.graphql({ query, variables: { user_id, nextToken } });
  const page = data.queryBukkensByUserId;
  const items = acc.concat(page.items);
  return page.nextToken ? fetchAll(page.nextToken, items) : items;
};`,
  files:['amplify/backend/api/…/schema.graphql','src/graphql/','src/hooks/use-bukken-detail.js','src/hooks/use-bukken-list.js'],
  say:'Nhược điểm nên chủ động nêu: một partition <code>sort = 1</code> dồn hết traffic vào một chỗ (hot partition). Ổn với dữ liệu nhỏ; lớn hơn thì chia theo tháng hoặc shard.'},

 {g:'Dữ liệu',t:'Một bảng cho phòng, nội thất, thiết bị, ngoại thất; sinh mã tự tăng',
  s:'Bảng OtherObject chứa nhiều loại đối tượng, phân biệt bằng object_kind; phần riêng của từng loại nằm trong field_list dạng JSON.',
  flow:[
   ['FE','Tạo một thiết bị: gọi <code>getNextOtherObjectId</code> để lấy mã kế tiếp.'],
   ['Lambda','Query GSI-sort giảm dần, lấy mã lớn nhất, cộng 1, đệm đủ 6 chữ số.'],
   ['FE','Upload ảnh trước (nếu có), rồi <code>createOtherObject</code> với <code>object_kind</code>, <code>bukken_id</code>, <code>user_id</code> và <code>field_list</code> là chuỗi JSON.'],
   ['DynamoDB','Đọc lại theo GSI của nhà, FE lọc theo <code>object_kind</code> và <code>JSON.parse(field_list)</code>.']],
  cfg:[['Được','Thêm loại mới không phải tạo bảng hay đổi schema'],['Mất','Không query, validate hay index được field bên trong JSON'],['Mã tự tăng','DynamoDB không có auto increment. Cách “đọc max + 1” có thể trùng khi hai người tạo cùng lúc, nên phần import CSV phải chạy lần lượt từng dòng']],
  code:`// Cách an toàn hơn: bộ đếm nguyên tử, để trả lời câu "bạn sẽ cải tiến gì"
const { Attributes } = await ddb.update({
  TableName: 'Counter', Key: { name: 'other_object' },
  UpdateExpression: 'ADD #v :one',
  ExpressionAttributeNames: { '#v': 'value' },
  ExpressionAttributeValues: { ':one': 1 },
  ReturnValues: 'UPDATED_NEW',
}).promise();
const code = String(Attributes.value).padStart(6, '0');`,
  files:['src/hooks/use-create-other-object.js','src/hooks/use-create-room.js','amplify/backend/function/getNextOtherObjectId/ (và 5 hàm getNext… khác)'],
  say:'Đây là câu chuyện trade-off tốt: linh hoạt đổi lấy khả năng truy vấn, và một race condition mà bạn nhận ra cùng cách sửa.'},

 {g:'Dữ liệu',t:'Upload ảnh, tài liệu: S3 và CloudFront; tải về dạng zip',
  s:'Trình duyệt upload thẳng lên S3 bằng quyền tạm, không đi qua server. Đọc thì qua CDN.',
  flow:[
   ['FE','Nén ảnh ở trình duyệt: cạnh dài tối đa 1280px, chất lượng 85.'],
   ['Cognito','Identity Pool đổi JWT lấy access key tạm thời của nhóm người dùng.'],
   ['S3','<code>Storage.put(key, file, {level: "public"})</code>. Key có dạng <code>{user}/{nhà}/{loại}-{id}/{thời gian}_{tên file}</code> để không ghi đè nhau.'],
   ['AppSync','Lưu <b>key</b> của file vào DynamoDB, không lưu URL đầy đủ.'],
   ['CloudFront','Khi hiển thị, ghép tên miền CDN (biến <code>NEXT_PUBLIC_CDN_RESOURCE</code>) với key.'],
   ['Lambda','Tải nhiều file: <code>publishInformationZipFile</code> đọc các object trong một thư mục S3 dạng stream, nén thành zip bằng <code>s3-zip</code> rồi ghi lại lên S3.']],
  cfg:[['Biến môi trường','<code>NEXT_PUBLIC_…</code> được nhúng vào bundle lúc build, nên <code>amplify.yml</code> ghi ra <code>.env</code> trước khi chạy <code>yarn build</code>'],['level public','Trong Amplify nghĩa là prefix <code>public/</code> mà mọi người dùng của app truy cập được theo quyền của nhóm, không phải bucket mở ra internet']],
  files:['src/utils/ (resize, upload)','amplify/backend/storage/','amplify/backend/function/publishInformationZipFile/'],
  say:'Upload thẳng lên S3 giúp không tốn băng thông server và tránh giới hạn payload 6MB của Lambda.'},

 {g:'Salesforce',t:'Tra cứu Salesforce tức thời khi khách thêm nhà',
  s:'Khách nhập mã nhà, Lambda lấy token OAuth, chạy SOQL, map field rồi trả về cho FE xem trước khi đăng ký.',
  flow:[
   ['FE','Nhập mã nhà, gọi query <code>getBukkenViews(bukkenNo)</code>, cần đã đăng nhập.'],
   ['SSM','Đọc username, password, client id, client secret của Salesforce bằng <code>getParameters({WithDecryption: true})</code>.'],
   ['Salesforce','POST tới endpoint OAuth (grant type password), nhận <code>access_token</code> và <code>instance_url</code>.'],
   ['Salesforce','GET <code>{instance_url}/services/data/v57.0/query?q=SELECT … WHERE …</code>. Lỗi thì lấy token mới và thử lại 1 lần.'],
   ['Lambda','Không thấy thì trả 404. Thấy thì đổi tên field Salesforce sang tên field của app, rồi kiểm tra DynamoDB: mã đã được đăng ký thì trả 409.'],
   ['FE','Hiện thông tin để khách xác nhận, rồi mới tạo bản ghi.']],
  cfg:[['Vì sao phải qua Lambda','Secret Salesforce không được nằm ở trình duyệt, và Salesforce chặn CORS mặc định'],['Secret','SSM Parameter Store loại SecureString, tách đường dẫn theo env. Role của Lambda cần <code>ssm:GetParameters</code>, khai báo trong <code>custom-policies.json</code>'],['Kết nối AppSync','Trong schema: <code>@function(name: "getBukkenViews-${env}")</code>. AppSync gọi Lambda như một resolver']],
  code:`const token = await axios.post(LOGIN_URL + '/services/oauth2/token',
  new URLSearchParams({ grant_type: 'password', client_id, client_secret,
                        username, password }));
const { access_token, instance_url } = token.data;

// tên object / field ở đây là ví dụ
const soql = "SELECT Id, Name, Address__c FROM Property__c WHERE No__c = '" + escapeSoql(no) + "'";
const res = await axios.get(instance_url + '/services/data/v57.0/query', {
  params: { q: soql }, headers: { Authorization: 'Bearer ' + access_token } });

if (res.data.totalSize === 0) return { statusCode: 404 };`,
  files:['amplify/backend/function/getBukkenViews/src/','src/components/top/bukken-regist-info-table.js','amplify/backend/function/getBukkenViews/custom-policies.json'],
  say:'Nếu được hỏi cải tiến: thay password grant bằng <b>JWT bearer</b> hoặc client credentials, cache token giữa các lần Lambda còn “ấm”, luôn escape giá trị đưa vào SOQL.'},

 {g:'Salesforce',t:'Cron mỗi đêm: đẩy dữ liệu về Salesforce bằng Bulk API',
  s:'EventBridge gọi Lambda lúc 00:00 giờ Nhật. Lambda đọc dữ liệu từ DynamoDB, đổi sang CSV và upsert theo thứ tự cha trước con sau.',
  flow:[
   ['EventBridge','Rule <code>cron(0 15 * * ? *)</code>. Cron chạy theo <b>UTC</b>, nên 15:00 UTC là 00:00 JST.'],
   ['Lambda','<code>uploadToSalesforce</code>, timeout 600 giây. Lấy token Salesforce một lần, dùng cho cả lượt chạy.'],
   ['AppSync','Đọc lần lượt các trang Bukken, OtherObject, History, User.'],
   ['Salesforce','POST <code>/services/data/v55.0/jobs/ingest/</code> tạo job: object, <code>operation: upsert</code>, <code>externalIdFieldName</code>, định dạng CSV.'],
   ['Salesforce','PUT nội dung CSV lên job, rồi PATCH <code>state: UploadComplete</code> để Salesforce bắt đầu xử lý.'],
   ['Lambda','Hỏi trạng thái mỗi 5 giây cho tới khi <code>JobComplete</code>, <code>Failed</code> hoặc <code>Aborted</code>.'],
   ['Lambda','Xong Bukken mới sang OtherObject, rồi History, vì con tham chiếu cha qua external id.']],
  cfg:[['Khai báo cron','<code>amplify add function</code> chọn “recurring schedule”. CLI sinh <code>AWS::Events::Rule</code> và <code>AWS::Lambda::Permission</code> trong file CloudFormation của function'],['External id','Field trên Salesforce giữ id của portal. Nhờ nó, upsert chạy lại nhiều lần vẫn không tạo bản ghi trùng (idempotent)'],['Vì sao Bulk API','Một job chứa rất nhiều bản ghi, không tốn quota REST theo từng bản ghi']],
  code:`exports.handler = async () => {
  [AccessToken, InstanceUrl] = await generateAccessToken();
  for (const Uploader of [BukkenUploader, OtherObjectUploader, HistoryUploader]) {
    const u = new Uploader();
    await u.upload();   // tạo job -> PUT csv -> PATCH UploadComplete
    await u.wait();     // poll 5s tới khi job kết thúc
  }
};

// tạo job (tên object / field là ví dụ)
POST {instance_url}/services/data/v55.0/jobs/ingest/
{ "object": "Property__c", "operation": "upsert",
  "externalIdFieldName": "PortalId__c", "contentType": "CSV", "lineEnding": "LF" }`,
  files:['amplify/backend/function/uploadToSalesforce/src/index.js','amplify/backend/function/uploadToSalesforce/…cloudformation-template.json'],
  say:'Ba ý ghi điểm: cron theo UTC, upsert bằng external id để chạy lại an toàn, thứ tự cha trước con. Cải tiến: mỗi job Bulk API 2.0 chỉ nhận <b>một</b> lần upload, nên dữ liệu lớn phải tạo nhiều job; giá trị CSV cần escape dấu phẩy, nháy, xuống dòng; chỉ đẩy bản ghi thay đổi từ lần trước; đọc <code>failedResults</code> và cảnh báo khi có dòng lỗi.'},

 {g:'Cron và email',t:'Gửi email hàng loạt: cron 5 phút, SQS, SendGrid',
  s:'CS soạn thông báo và đặt giờ gửi. Cron tìm thông báo tới giờ, đẩy mỗi người nhận thành một message SQS, Lambda khác gửi từng email.',
  flow:[
   ['FE','CS tạo Information, chọn người nhận, đính kèm file, đặt giờ gửi. Mỗi người nhận là một bản ghi <code>InformationListSend</code>.'],
   ['EventBridge','<code>rate(5 minutes)</code> gọi <code>scheduleSendMail</code>, timeout 900 giây. CS cũng có thể bấm gửi ngay, gọi chính Lambda này kèm <code>informationId</code>.'],
   ['Lambda','Tìm Information chưa có <code>processed_date</code>, không phải bản nháp, giờ gửi đã tới.'],
   ['Lambda','Lấy danh sách người nhận bằng GSI, bỏ người đã rút khỏi dịch vụ. Email không quan trọng thì chỉ gửi cho người bật nhận thông báo.'],
   ['SQS','Mỗi người nhận một message, gửi song song tối đa 10. Sau đó ghi <code>processed_date</code> để lượt sau không lấy lại.'],
   ['Lambda','<code>handleSendMailSQS</code> nhận message, đọc file đính kèm từ S3, chuyển base64, gọi SendGrid.']],
  cfg:[['Vì sao cần SQS','Lambda chạy tối đa 15 phút. Tách từng email ra queue thì hàng nghìn email vẫn không timeout, và một email lỗi không kéo theo các email khác'],['Trong repo không có','Queue và event source mapping không nằm trong CloudFormation của repo, có vẻ được tạo tay trên console. Nên đưa vào IaC'],['Visibility timeout','Nên lớn hơn timeout của consumer (AWS khuyên gấp 6 lần) để message không bị xử lý hai lần']],
  code:`// producer
const list = await findDueInformation(now);          // processed_date rỗng, đã tới giờ
for (const info of list) {
  const targets = await queryRecipients(info.id);    // GSI theo information_id
  await Promise.all(targets.map(throttle(10, (t) =>
    sqs.sendMessage({ QueueUrl, MessageBody: JSON.stringify({ info, to: t.email }) }).promise()
  )));
  await updateInformation({ id: info.id, processed_date: now });
}

// consumer nên trả về message lỗi để SQS thử lại, quá N lần thì vào DLQ
return { batchItemFailures: failed.map((id) => ({ itemIdentifier: id })) };`,
  files:['amplify/backend/function/scheduleSendMail/src/','amplify/backend/function/handleSendMailSQS/src/','src/pages/cs/information/'],
  say:'Cải tiến nên nêu: consumer hiện nuốt lỗi nên SQS không thử lại, cần ném lỗi hoặc trả <code>batchItemFailures</code> và cấu hình DLQ. <code>processed_date</code> ghi sau khi đẩy queue, nên hai lượt chạy chồng nhau có thể gửi trùng; sửa bằng conditional update “giành quyền xử lý” trước khi gửi.'},

 {g:'Cron và email',t:'Lambda gọi ngược AppSync bằng IAM (SigV4)',
  s:'Lambda không có JWT của người dùng. Nó ký request bằng quyền của execution role, AppSync chấp nhận qua auth mode IAM.',
  flow:[
   ['Amplify','Khai báo function phụ thuộc API trong <code>backend-config.json</code>. CLI tự bơm endpoint AppSync, region, env vào biến môi trường và cấp quyền <code>appsync:GraphQL</code>.'],
   ['Lambda','Dựng HTTP request chứa query GraphQL.'],
   ['Lambda','Ký bằng <b>Signature V4</b> với credentials của execution role.'],
   ['AppSync','Kiểm chữ ký và rule <code>@auth(allow: private, provider: iam)</code>, chạy resolver như bình thường.']],
  code:`const req = new AWS.HttpRequest(appsyncUrl, region);
req.method = 'POST';
req.path = '/graphql';
req.headers.host = new URL(appsyncUrl).hostname;
req.headers['Content-Type'] = 'application/json';
req.body = JSON.stringify({ query, variables });

const signer = new AWS.Signers.V4(req, 'appsync', true);
signer.addAuthorization(AWS.config.credentials, AWS.util.date.getDate());
const res = await axios.post(appsyncUrl, req.body, { headers: req.headers });`,
  files:['amplify/backend/function/*/src/index.js (appSyncRequest)','amplify/backend/backend-config.json'],
  say:'Đi qua AppSync thay vì ghi thẳng DynamoDB để mutation kích hoạt subscription và <code>createdAt</code>, <code>updatedAt</code> được điền tự động. Đổi lại chậm hơn và thêm một lớp có thể lỗi.'},

 {g:'Cron và email',t:'Thông báo realtime trên thanh menu',
  s:'Navbar mở subscription GraphQL qua WebSocket. Bản ghi thông báo đổi thì số chưa đọc cập nhật ngay.',
  flow:[
   ['FE','<code>dashboard-navbar.js</code> gọi <code>API.graphql(graphqlOperation(onUpdateInformationListSend))</code> và <code>.subscribe()</code>.'],
   ['AppSync','Giữ kết nối WebSocket. Khi có mutation <code>updateInformationListSend</code> thì đẩy dữ liệu xuống.'],
   ['FE','Cập nhật danh sách thông báo; <code>unsubscribe()</code> khi component unmount.']],
  code:`useEffect(() => {
  const sub = API.graphql(graphqlOperation(onUpdateInformationListSend))
    .subscribe({ next: ({ value }) => refresh(value.data.onUpdateInformationListSend) });
  return () => sub.unsubscribe();   // quên dòng này là rò kết nối
}, []);`,
  files:['src/components/dashboard/dashboard-navbar.js'],
  say:'Subscription của AppSync chỉ bắn khi dữ liệu đổi <b>qua mutation AppSync</b>. Ghi thẳng DynamoDB sẽ không có sự kiện.'},

 {g:'Khác',t:'Import CSV, hồ sơ lần đầu, rút khỏi dịch vụ',
  s:'Ba luồng nhỏ hay bị hỏi thêm khi bạn kể về nghiệp vụ.',
  flow:[
   ['FE','<b>Import CSV</b>: <code>papaparse</code> đọc file ngay trên trình duyệt, kiểm tra từng dòng, tra user theo email bằng GSI, tạo bản ghi lần lượt và báo dòng lỗi.'],
   ['Lambda','<b>Hồ sơ lần đầu</b>: lưu tên, địa chỉ xong thì <code>sendMailWhenUpdateProfileFirstTime</code> báo cho CS qua SendGrid.'],
   ['Lambda','<b>Rút khỏi dịch vụ</b>: <code>withdrawalRequest</code> lấy id người dùng từ <code>event.identity.claims</code> (token đã được xác thực), không lấy từ tham số FE gửi. Rồi <code>adminDisableUser</code>, gửi email xác nhận, đặt <code>delete_flag</code>.']],
  files:['src/hooks/use-import-csv-bukken.js','src/hooks/use-import-csv-information.js','amplify/backend/function/withdrawalRequest/','src/pages/withdrawal/'],
  say:'Lấy danh tính từ token đã xác thực là chi tiết bảo mật đáng nhắc.'},

 {g:'Khác',t:'Deploy và CI/CD',
  s:'Amplify Hosting nối với nhánh git. Mỗi lần push, nó deploy backend trước rồi build frontend.',
  flow:[
   ['Git','Push lên nhánh gắn với một env.'],
   ['Amplify','Phase backend: <code>amplifyPush --simple</code> cập nhật CloudFormation.'],
   ['Amplify','Phase frontend: <code>yarn install</code>, ghi biến môi trường ra <code>.env</code>, <code>yarn build</code>, lấy artifact <code>.next</code>.'],
   ['Dev','Khi push backend từ máy: <code>yarn push-dev</code> gồm <code>amplify push</code> và script gắn lại trigger CustomEmailSender.']],
  files:['amplify.yml','package.json','update-…-prod.sh / -dev.sh'],
  say:'Rủi ro đã biết: cấu hình nằm ngoài IaC (trigger, queue) dễ mất khi deploy. Hướng sửa: đưa vào <code>amplify override</code> hoặc chuyển sang CDK.'}
 ],
 qa:[
  ['Vì sao chọn AppSync + DynamoDB thay vì REST + RDS?','Dữ liệu chủ yếu truy cập theo khóa (nhà của một người, đồ của một nhà), traffic thấp và không đều, nên serverless rẻ và gần như không phải vận hành. Amplify sinh CRUD, quyền và realtime từ schema nên làm nhanh. Đánh đổi: khó join, khó báo cáo, phải thiết kế index theo cách truy vấn từ đầu.','Why AppSync and DynamoDB instead of REST and a relational database?','Access is mostly by key: one owner\'s properties, one property\'s items. Traffic was low and uneven, so serverless was cheap and needed little operation. Amplify generated CRUD, authorization and real-time updates from the schema, which made delivery fast. The trade-off is weak joins and reporting, and you must design indexes around your queries up front.'],
  ['Cognito và bảng User trong DynamoDB liên kết thế nào?','Id của bản ghi User chính là username/sub trong Cognito. Cognito giữ mật khẩu, trạng thái và nhóm; DynamoDB giữ hồ sơ nghiệp vụ. Đăng nhập xong, FE lấy id từ token rồi gọi <code>getUser</code>. Khi tạo tài khoản, Lambda phải ghi cả hai nơi, nên cần tính tới trường hợp bước sau lỗi: tìm user trước khi tạo để chạy lại được.','How are Cognito and the User table linked?','The User record id is the Cognito username (sub). Cognito owns passwords, status and groups, while DynamoDB owns the business profile. After sign-in the frontend takes the id from the token and calls getUser. Account creation writes to both places, so the Lambda looks the user up first, which makes a retry safe if a later step fails.'],
  ['Cron job được cấu hình ra sao, và nếu nó chạy lỗi thì sao?','EventBridge rule khai báo trong CloudFormation của function, giờ theo UTC, kèm quyền cho EventBridge gọi Lambda. Đồng bộ dùng upsert theo external id nên lượt sau chạy lại là tự lành. Điểm còn thiếu mình sẽ bổ sung: alarm CloudWatch khi Lambda lỗi, DLQ cho lời gọi bất đồng bộ, và lưu kết quả từng lượt chạy.','How is the cron job configured, and what if it fails?','It is an EventBridge rule in the function\'s CloudFormation, scheduled in UTC, with permission to invoke the Lambda. The sync upserts by external id, so the next run repairs a failed one. What I would add is a CloudWatch alarm on errors, a dead-letter queue for the async invocation, and a stored result for every run.'],
  ['Vì sao tách gửi email qua SQS?','Nếu gửi hết trong một Lambda thì số người nhận tăng sẽ chạm giới hạn 15 phút, và lỗi giữa chừng không biết đã gửi tới ai. SQS cho mỗi email một message: xử lý song song, thử lại riêng từng email, giữ được tốc độ phù hợp với giới hạn của SendGrid.','Why send email through SQS?','If one Lambda sent everything, a longer recipient list would hit the 15-minute limit, and after a failure you could not tell who had been emailed. With one message per email you get parallel processing, a separate retry for each email, and a sending rate that respects SendGrid\'s limits.'],
  ['Bạn quản lý secret của Salesforce và SendGrid thế nào?','Nằm trong SSM Parameter Store dạng SecureString, tách theo env. Chỉ role của Lambda cần dùng mới có quyền đọc. FE không bao giờ thấy secret; mọi lời gọi bên thứ ba đi qua Lambda. Không ghi secret ra log.','How do you manage the Salesforce and SendGrid secrets?','They live in SSM Parameter Store as SecureString, separated by environment, and only the Lambda roles that need them can read them. The frontend never sees them because every third-party call goes through a Lambda. They must also stay out of the logs.'],
  ['Khó khăn lớn nhất của dự án là gì?','Đồng bộ Salesforce. Hai hệ thống có mô hình dữ liệu khác nhau, bản ghi con cần cha tồn tại trước, và job Bulk chạy bất đồng bộ. Cách làm: external id chung, upsert theo thứ tự cha trước con, chờ từng job xong rồi mới sang job sau. (Thay bằng trải nghiệm thật của bạn nếu khác.)','What was the hardest part?','The Salesforce sync. The two systems model data differently, child records need the parent to exist first, and Bulk jobs run asynchronously. We used a shared external id, upserted parents before children, and waited for each job to finish before starting the next. (Replace this with your own experience if it differs.)'],
  ['Nếu làm lại bạn đổi gì?','Nâng Lambda từ Node 14 và SDK v2 lên bản còn hỗ trợ với SDK v3; mã tự tăng dùng bộ đếm nguyên tử; đưa SQS và Cognito trigger vào IaC; đồng bộ phần thay đổi thay vì toàn bộ; DLQ và alarm; dùng luồng reset mật khẩu có sẵn của Cognito.','What would you change if you built it again?','Move the Lambdas from Node 14 and SDK v2 to a supported runtime with SDK v3, use an atomic counter for running numbers, put SQS and the Cognito triggers into infrastructure as code, sync only changes instead of everything, add dead-letter queues and alarms, and use Cognito\'s built-in password reset.']
 ]
};

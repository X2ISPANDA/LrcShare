# LrcShare

「全球最小滚动歌词分享网站」——收录歌词、专辑、艺术家信息，支持多语言逐字歌词、普通用户账号与登录投稿、听众歌曲分享、账号评论、全站图片灾备、开放 API，主站服务端渲染（SSR）并对全站页面做静态预渲染。

- 主站：[lrcshare.com](https://lrcshare.com)（自建 VPS · Nginx + SSR，1690+ 页 SSG 预渲染兜底）
- 开放 API：[api.lrcshare.com](https://api.lrcshare.com) ｜文档：[api.lrcshare.com/docs](https://api.lrcshare.com/docs/)
- 仓库：[X2ISPANDA/LrcShare](https://github.com/X2ISPANDA/LrcShare)
- 基础设施：[初七云](https://chuqiyun.com/) <img src="https://img.shields.io/badge/Server-初七云-4a6cf7?logo=data%3Aimage%2Fpng%3Bbase64%2CiVBORw0KGgoAAAANSUhEUgAAADoAAAAhCAYAAACIqrhwAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAcISURBVFhHzZkJbFRVFIZHhVKobCXYFCoYliC4RYtR1KRikMQFEKWoKKIEaIGAVhTiRlVUQBRBRcQFkLpR2ZEdrBoFFVxxX6LGfY97jOZ95h%2FO4Mzpnc60aORPXu68l3fe3O%2Fde88957xYrB7qXhZ1BQYClwEzgLuB%2B4C5wBTgIqC4y7ioibdNVpvpUTugNzAMuASYCEwARgNnA8fnL4zae7v%2FVCUlNALOAx4HPgC%2BAD4DPgTeBl4HXgNeAV4GtgIPAyMKKqMDdj8I9gFOAK4BFgKPAg8C84F5wBzgDuB2YBZwEzBG0AWLoryUTv3bAvoCzwC%2FAF8D7wNvAjsNbAfwvME9DdQAW6zVtaXAIOA44GZgFbDEQO%2B1GSFAwc20WTINuNFmiNqpNtq99LJ8H%2FdQ8bc%2FHfgd%2BBH42Ebz3SxANwPrbQasBTZZuwJ4CFhko5gJ9HqgErjaZsF1wNCWy2nle9sgdRxGLrCMXfoK%2BKSBoGtsBJcDj9lUbSjoFbaO9Xts3sqowPe7fqpkX3vz0je2Hj%2Fdi0AvtXZMi8VRvu9%2B1gJuNcjvM4Dq0G8dbwGvAtsaAKpDXlutPLeAb6kDVGtVXlpef2hsB409Q0aZ45HkeEKgckTytLomMHVe3lEdU2e1DjWymUAfMG8rzzwbuAoYB5QDFwOT7YXLeaUD1f2CLfEcdap4FI2BNwxUzseDfmTnuqeiWxkH%2BWd0mkRL4Azz0hvqANX61zQtaT2Nlv45RYujpkB325M1jQUeAh2rNm9D0haWScCFBvkr8JMDlTPStTVdR9PJ2ybLAoAX6hjR1epswYzs9kXgGPO2GlUPqj1WM%2BBUb5dG8a3kpTSgn9tUXlVUETX1lsnqMYb9DeSpAGi1nU%2FwdpkEHGnrdVIAVNO9PLY%2BC8cEHGWQfwZAf5DjOXho1MbbeVlIpxcWWqN6AbNi8xrgPHY9ewBwbQC0zH4f7W1qCbjSQP8IgOraEG8TEnC5hYAhUDmqYm%2BTrfKrohb2fB0eVO0Ab1NL1pkQqNqdCiC8TUjAPbY%2BPajaOXsavgH9bK16UB3nx9bWnUjoAQlv60E1le%2F394dk0dRK4NkAqM7Hepv6qnlV1M22Ig86UglEbFmG5WUOJwQaya37%2B0PqMi5qCzxn0ZJabTFySk9YINHX29RXioRsjSo68qDluZvo4G1SZGsxHWiFvz%2BkwydEebYNaKNXtnFDUmSjazpXqneu5ZvKaHSU5s%2FNLu8sXEUzYHwAdITy2JyNUVdvkyLLLdOBTvb311eFlfEOKkhQECHvm7yvamqf7G1CarMiam7TNgjaZG3U2dukyAL0EKjW6AJ%2Ff33Vbkp0oIFqL%2FWxbpWCAm8TUu4j8ecoQqoITN1RsXVRobdJkTmREOjPwPZYKft5m%2FrIYmiNpg%2FqFR%2FPbzs7w0iYFDJaXuqd0ShFdrENGaItc9kh0G%2Ft%2FERvUx%2FZGpUH9qALFEQUzqOZt6mlanIMTtGRB1WdaaA3qSWVKAw0FBkp%2FNusPNXbZSPgFNteQmmaspfx3iYkreMMkVHm6W%2FFr%2FcM1oNq6%2FlNqZi3yySgh42kHFAIVOe9vJ0XcKhBpot1yzLuoQklhYEeNFHx03qd2aOUHG8bEtDTPOpGc0QeVPno9Fhl3c%2BzgF6Q6bIXgY7cHdRvjJdRi%2BOx75aoc6yGRikP7DEovhmryvdXADSReCvAXwf0Kal0DzB1mRgVWScSlQY5Op%2BPCnRxPJpJI9V0bb%2FVnqy9OJSPJjujIRYiKofVcYHCwngK5zMbc9OSRi8EqgqDRlf5qYJ0lTsSf6aOqP6jUud2G0lVAX0%2BmgCVI9L2oiBD%2F3sW0N%2FgFBQIUJWLxGiGQJV46%2F%2B1j8bDQINLDkrU9ottdSmmdUb6LgCaqBmpRqQ1rbJK4priZRXKVCDzsW4IdPf2YtBqlRTcBdxmxeu6akY6BKlEXy96uP32oGfa78NSQItPj0cxilElTeUQ6P9ZBRSoUrXxudV0UMZin0gEmw5Us6V3Cqh0xDBaAU8a7Jd7GaicZkXukqhjor9yPDaN04Hq6JNKabKR1WcDOSetVxXHGgKqrUXrVZGRPk%2FI2zYEVIBaz%2BXNlqaGejmr4x%2B%2B6gItBY5Ntqkl1U7tA5K2HY2u1mY2oPoMoXM5J5UlByu3NQelkc0WVHBar6oEnhZbECgC7IqazjGH5EE1bQfHtmVR2e82PJ41aA0IQNNYnyk0ld%2Bxl6DyyYsGrZqRWo2gOtgz8ZwOU2lt28Cdtr0IWDXe5OK16sRyRjoUOiq2HdS0KipK7ZXTyqjABkWwavU%2FOgR9iL89g%2BLVQq0HeTx1TtNSI6epqXUor6kKQP%2F2lek71rEyXo1QQU4d0Whr1JSvqtVa1DTUaBS3rq5d902rmngVUuGsCmmqL58Uq%2FmnH38Dt0lh4XY62AwAAAAASUVORK5CYII%3D&logoColor=white" alt="Cloud 初七云" height="20" align="absmiddle">

## 功能

### 歌词核心

- **歌曲页**：歌词区双下拉自由组合——**版本下拉**（多语言版本与各来源版本混排，可整体混合或单选）× **格式下拉**（LRC / 增强逐字 / 逐字 / TTML 四格式，无词级数据自动置灰）；外文歌词原文译文上下对照、日文假名注音与中文/粤拼逐字注音、单选译文时自动补齐原文公共行（语气词 / 间奏）；TTML 版本结构化渲染——对唱左右分列、和声斜体、翻译随行、段落（songPart）分组；复制内容跟随当前所选版本与格式，页内嵌入 B 站 / YouTube 播放器，口令解锁隐藏歌词
- **多语言歌词体系**：歌词行表按「语言 × 类型（原文/译文/罗马音）」存储，一首歌任意多版本、多语言；LRC / TTML 上传自动识别语言并拆轨（29 种语言标注、15 个文字系统自动检测）；音译语言码全线遵循 BCP47（`zh-Latn-jyutping` / `ja-Latn` 等，不折叠不臆造）
- **歌词版本与 LunaBeat 来源**：已入库的 [LunaBeat TTML Hub](https://2755337087.github.io/ttml-hub/) 来源歌词版本带 LunaBeat 署名；版本展示顺序由管理端「版本」弹框统一维护（填位次 + 置顶），一个序号同时控制歌曲页 TTML 版本下拉与 LRC 源下拉的混排顺序和默认选中
- **歌词库**（`/songs`）：全站收录歌曲一页浏览，每页 30 张卡片服务端分页，歌名 / 歌手 / 专辑搜索，分页与搜索状态写入 URL，首页静态预渲染、翻页零刷新

### 搜索与浏览

- **首页**：单曲 / 专辑 / 歌手 / 歌词四维搜索，实时下拉建议，歌词命中片段预览，结果过多时进入全局搜索浮层；终版权重排序（整串连续命中 > 名称全等 > 整词 / 子串分档），召回层为 `search_text` 冗余列 + pg_trgm GIN 索引，为万级曲库储备
- **艺术家**：按名称、别名搜索，按身份类型（演唱 / 作词 / 作曲 / 编曲）筛选，A-Z 拼音分组 + 首字母索引；艺术家主页含社交平台链接，作品按四种身份分组
- **专辑页**：多碟专辑按 Disc 分组展示曲目表，点击直达歌词页
- **贡献者**：卡片墙 + 个人主页，记录贡献标签（歌词 / 翻译 / 校对 / LOGO / 文案 / 代码等）与作品列表；目录已账号化——读账号库公开函数，43 位历史贡献者平滑迁移为账号（作品归属与署名不变），停用账号已发布作品署名保留，仅投歌词版本的账号也纳入目录
- **其他**：文章区（浏览量统计、分页）、友链、赞赏页、关于页、评论（账号评论）、更新日志（`/changelog`，按日期归档折叠）、数据结构（`/schema`，库结构拓扑 + 变更时间线，均自动生成）
- **顶栏导航**：9 个一级入口（首页 / 歌词库 / 歌曲分享 / 贡献者 / 逼逼 / 投稿 / 赞助 / 关于 / 友链），带子项的入口用 `el-menu` 组件化下拉（歌词库 → 歌曲 / 歌手 / 专辑；投稿 → 歌词投稿 / 歌曲分享投稿；关于 → 关于本站 / 更新日志 / 数据结构）；全站搜索收成顶栏一个搜索框，点击或 `Ctrl/⌘+K` 打开命令面板式弹层；开放 API 文档入口下放到页脚

### 歌曲分享与全站播放器

- **歌曲分享墙**（`/music-shares`）：听众与音乐人可分享单曲或整张专辑，粘贴链接当场识别标题、艺人、封面并可试播验证；同曲同平台与跨平台同名同歌手双重查重；投稿进审核队列，通过后才上墙
- **三家平台**：网易云音乐（支持单曲 / 专辑识别、逐句歌词、专辑曲目快照自动联播）、YouTube、SoundCloud；播放链路**服务端实时换链，不保存任何音频直链**，会员 / 无版权曲目返回明确中文提示
- **专辑联播**：专辑链接自动拉取完整曲目清单作为快照入库，卡片带「专辑 · N 首」角标，全局播放器显示「专辑第 X/Y 首」，队列面板列出整张专辑，支持上下首、点击定位、播完自动联播
- **全局悬浮播放器**：左下角 APlayer 风格悬浮球（封面播放中旋转）→ 展开粉白卡片（旋转封面 / 进度 / 音量 / 逐句歌词面板 / 队列）；SPA 单例跨页保活、站内跳转不中断；列表循环 / 单曲循环 / 随机播放三态模式记忆在本地；首次进站随机加载一首（遵循浏览器自动播放策略，不做静音绕过）
- **音乐人自荐**：创作者分享本人原创作品显示琥珀色「音乐人」标签与公开联系方式（链接类一键跳转、号码类一键复制，填哪些展示哪些），自荐作品首页顶部跑马灯展示；普通听众分享仍标注「推荐人」，两套体系互斥
- **首页音乐推荐**：全库随机推荐卡（封面 / 平台 / 推荐理由 / 播放 / 换一首）+ 站长限时推荐位（后台设截止时间，有效期内固定卡位、多条 30 秒轮播、到期自动回落随机，不下线分享本身）；底部优秀贡献者头像通栏，纯歌曲分享账号不进贡献者榜单（与歌词作品物理隔离）

### 投稿体系

投稿已登录化：歌词与歌曲分享投稿均须登录并完成邮箱验证，投稿页是**独立页面**（`/submit`、`/music-share/submit`，与账号外壳分离），入口在用户中心侧栏与顶栏「投稿」下拉里；旧地址 `/account/submit`、`/account/music-share/submit` 自动反向跳转。写入由服务端云函数校验会话与作品归属后落库，匿名直写通道收紧。

- **歌词投稿**：单曲 / 批量双模式，投稿人身份取自登录账号、多艺术家标注、专辑自动联想、编曲标注、视频链接；批量模式支持多选 LRC / ZIP 上传，公共字段预设 + 逐行覆盖，「含音译」逐行勾选
- **歌曲分享投稿**：平台按推荐优先级分组并标注各家局限，识别结果可当场试播自证；投稿人可自选是否公开联系方式，可借投稿「更新 / 清空」本人资料（两个投稿页共用同一身份区组件，意愿互斥，审核端不展示）
- **投稿时间轴查重**：提交补充版本前自动比对该歌全部已发布版本（含 TTML 转 LRC 跨格式）——原文前 3 行开始时间戳毫秒级一致即判定照抄他人时间轴并拦截；仅提交更好译文（连原文带译文一起粘贴）放行；数据加载失败不拦截，由审核端兜底
- **统一时长组件**：全链路（6 个输入点 + 存量数据）收口为 `mm:ss` / `mm:ss.xxx`，分 / 秒 / 毫秒三个数字框（分秒必填、毫秒可选，秒 0–59 硬限制），空值统一为 null；投稿导入 LRC 时自动读取 `[length:]`（含三位毫秒）预填、不覆盖手填，开放 API 对外统一输出整数毫秒
- **自助修改已发布内容**：已发布歌词按版本各列一条，「修改」打开与投稿同款整包弹框（歌曲资料 + 该版本歌词，TTML 亦拆出语言版本供核对），提交进审核、站长账号免审直写；同账号同版本同时只允许一条待审申请（按版本唯一索引），重复提交提示去编辑那条；早期无投稿记录的已发布歌曲同样可改 / 可删，首次操作自动补建承载投稿记录
- **自助删除与撤回**：已发布内容可下线（按版本或整歌，最后一个版本才整歌下线）、移入垃圾箱、恢复、彻底删除；待审投稿与待审修改申请提供「撤回」——进垃圾箱并给站长补发「已撤回、无需审核」邮件，整条数据可恢复
- **投稿与修改共用一套实现**：`src/lib/songPayload.ts` 统一 song_data 组装与校验（含 TTML/LRC 解析、格式锁、语言拆分），专辑选择统一走 `AlbumPicker`（聚焦列库内专辑、点选带出年份封面简介与专辑艺术家，选不中则手输新建），避免两条链路行为漂移

### 用户账号体系

- **注册与登录**：邮箱注册（Cloudflare Turnstile 人机验证、昵称全量唯一大小写不敏感、密码 8–128 位且含字母数字）；邮箱验证（含邮件短链 `/v/:code` 直达）；邮箱密码登录，支持 TOTP / 备用码两步验证；忘记 / 重置密码（含邮件短链 `/r/:code`）
- **邀请激活**：站长向贡献者本人邮箱发送邀请，点击链接即证明邮箱所有权，激活页邮箱预填只读、只需设置密码（免验证码）；手动私发的邀请链接保持原流程
- **用户中心**（`/account`，需登录且完成邮箱验证）：侧栏 5 项——我的投稿（统一查看账号名下已发布歌曲 / 补充版本 / 歌曲分享与在审 / 被拒 / 撤回投稿，状态筛选 + 标题搜索 + 总数 / 跳页 / 每页条数分页）、公开资料（`/account/profile`：昵称 / 头像 / 简介 / 联系方式与公开意愿）、账号安全（`/account/security`：换绑邮箱、修改密码、两步验证管理）三项账号页，加上「歌词投稿」「歌曲分享投稿」两个同级投稿入口；旧书签 `/account/profile#security` 自动跳到独立安全页
- **工作台外壳**：账号页与站长后台（`/admin/*`）共用同一个侧栏实例，桌面端为**双栏独立滚动**（页面不滚、左右两栏各滚各的，侧栏永不移动；管理 17 项按概览 / 审核 / 内容 / 运营 / 系统折叠、当前分组自动展开），移动端菜单收进一行「菜单 · 当前页名」按钮、点开从左侧滑出抽屉，选中即关
- **会话机制**：Better Auth 服务端会话 cookie，经 `mail.lrcshare.com` 跨子域携带凭证；与管理员 Supabase Auth 会话物理隔离

### 管理后台

歌曲 / 专辑 / 艺术家 / 文章 / 友链 / 赞赏 / 歌词投稿审核 / 歌曲分享审核 / 歌词存疑 / 账号管理 / 评论管理 / 邮件日志 / API Key / API 用量 / IP 封禁 / 站点设置，桌面表格 + 移动端卡片双形态自适应，见 `src/views/admin/`。后台与用户中心共用同一套工作台外壳（`src/layouts/AccountLayout.vue`），菜单项文案唯一数据源为 `src/lib/adminNav.ts`，新增后台页只需在其中登记一次。

- **批量审核**：批量投稿按批折叠一键整审；Excel 式表格逐列统一填充（可指定仅勾选行）、单元格逐行微调、行级通过 / 拒绝混合决定；移动端自动切折叠卡片，顶部吸附工具条；**修改申请同样进批量**——「申请改动」列高亮列出与线上不一致的字段，点字段上的 ✕ 即撤销该字段（回退原值 = 不采纳），其余字段与整条拒绝沿用原批量逻辑
- **修改申请逐字段采纳**：审核弹框只列有差异的字段（歌词按时间戳 + 文本逐行比对，可用「显示全部字段」核对），可部分通过——未采纳字段保留线上原值；打开弹框会重拉最新申请内容，内容已变则提示刷新，请求另带 `base_song_data` 做并发校验（不一致返回 409 `STALE_APPLICATION`），杜绝缘旧快照上线
- **歌词版本管理**：「版本」弹框列出全部已发布版本，填位次或置顶即可调整前台顺序，保存批量归一化写回 `sort_order`
- **歌曲管理服务端分页**：10/20/50 条每页 + 跨歌名 / 别名 / 歌手 / 专辑名搜索下推数据库（专用 RPC，执行权已从 anon 收回）
- **账号管理**：查看 / 停用普通用户账号、管理邀请激活；停用账号已发布作品署名保留。原贡献者资料表管理与「合并贡献者」入口随目录账号化下线
- **评论管理**：查看 / 删除账号评论（删除留占位），按歌曲 / 账号检索
- **歌曲分享管理**：手动识别添加、审核通过 / 拒绝（带邮件通知）、编辑、撤回、删除、查重提示，通过后幂等追加「歌曲分享」标签
- **艺术家即建即补**：录歌 / 审核中输入新艺术家回车即建，点头像弹窗就地补全 ID、资料与社交链接

### 全站图片灾备

- **双备份架构**：站内全部图片（专辑封面、艺人头像与背景图、单曲封面、贡献者头像、友链头像、文章封面、歌曲分享封面共 7 张表 8 个备份列）在保留原外链（B站图床等）的同时，自动备份一份到阿里云 OSS；站点 Logo / favicon、首页大图、赞赏码、隐藏歌词占位图等代码常量图同样纳入
- **内容哈希寻址**：对象 key 为图片内容 SHA-256（`backup/{哈希前2位}/{哈希}.{ext}`），同一张图物理上只存一份（647 处引用去重为 615 个对象）；公共读桶，RAM 子账号仅授 `backup/` 目录读写，密钥只存服务端
- **自动转存**：后台新增 / 修改图片保存时由自建服务器的 `POST /api/image-backup` 抓图转存（香港节点直连 B站图床实测约 0.8 秒），URL 未变更且已有备份自动短路，转存失败不阻断保存并提示回填脚本（`scripts/backup-images.mjs`）补齐
- **一键切换图片源**：后台系统设置在「原外链 / OSS 备份」间切换：默认原外链（OSS 零流量费用），图床故障时一键切 OSS，前台经 Supabase 自定义 fetch 递归替换全部图链，缺备份自动回退原地址；客户端引导时校对库内最新值，构建快照过期则丢弃内嵌数据强制重拉，**切换实时生效、无需重新部署**，任意一次重新构建后自动恢复零额外请求
- **前后台隔离**：灾备开关只作用于前台；后台管理界面始终显示、编辑原始外链

### 系统状态监控

- **首页整块面板**（「优秀贡献者」下方）：四项服务可用性与延迟（页面渲染 / 接口服务 / 数据接口 / 数据库）、磁盘与内存占用（细环 + 阈值配色）、1 分钟负载、连续运行时长，以及最近备份、证书剩余天数、容器状态（生产环境才有值）
- **实时 + 快照双源**：优先 `/api/status` 实时探测（30 秒缓存）；函数不可用时退回巡检脚本产出的 `/status.json` 快照，并在面板上标注「巡检快照 · N 分钟前」，不会显示空白
- **可复用组件**：`src/components/monitor/` 下 `StatusPanel` / `MetricTile` / `ServicePill` + 公共类型，数据由 props 注入，后台仪表盘与移动端可直接复用
- **不暴露敏感信息**：只公开占用率、可用性与延迟，不含 IP、路径、账号；版本号来自部署时写入的 `/opt/lrcshare/DEPLOYED_COMMIT`（未写入时显示「未标记」）

### 开放 API（api.lrcshare.com）

- **六组端点**：搜索 / 歌曲列表与详情 / 专辑 / 艺术家 / 歌词 / 全库目录快照
- **双查询模式**：关键词模糊搜索 + `title`/`artist` 结构化组合查询（artist 支持数组多艺人 AND 查询与斜杠串兜底），歌名、艺术家别名全覆盖
- **一份词级数据四种格式**：LRC / 增强逐字 / 逐字 / TTML，语言筛选与译文公共行补齐由服务端完成
- **行表 = TTML 语义全量投影**：双值词标签 `<偏移:词长>`、行级属性（ttm:agent / 角色等）原样透传、段落时间窗、head 元数据（songwriters / amll:meta）全量透传、词级 Ruby 注音（支持多音节）、body dur 参考总时长；`ttml_text` 原文保持字符级真相源——下游无需自己写 TTML 解析器
- **字段对齐音频标签标准**（ID3v2 / Vorbis Comment）：作词 / 作曲 / 编曲 / 曲目号 / 碟号 / 流派 / 专辑艺术家一应俱全，封面统一取专辑封面；歌词响应携带来源署名链路（署名取自账号库公开函数，与主站同源，贡献者资料表归档后不受影响）
- **省额度设计**：全库目录快照供批量调用方本地预过滤；网关缓存（列表 10 分钟 / 详情 1 小时）+ 单 IP 速率限制 + robots/WAF 两层反爬
- **Key 全链路治理**：强制 `X-API-Key` + catalog-first 会话令牌（24h 内复用，无需每次换），后台可签发 / 封禁；每个请求按 KEY 与来源 IP 入库记账，后台「API 用量分析」按 KEY → IP 两级聚合展示调用量；每个 Key 可单独设每日 / 每分钟配额，超限返回 429 并附 `Retry-After`；被拒请求（未带 Key / 未登记 Key / 超配额）单独入账便于识别扫描；异常 IP 一键封禁、网关处理链入口即时拦截（纯 IP 粒度，不影响同 Key 下其他用户）
- **文档与生态**：[api.lrcshare.com/docs](https://api.lrcshare.com/docs/)（VitePress，含快速开始、字段表、FAQ 与 Lyrico 客户端集成保姆教程）；官方 Lyrico 插件已提交 [Lyrico-Plugins](https://github.com/Replica0110/Lyrico-Plugins) 仓库

### 云函数与账号服务（mail.lrcshare.com）

主站由自建 VPS（Nginx + SSR）承载，服务端函数能力经 `mail.lrcshare.com` 子域对外提供：

- **邮件通知**：新投稿即时通知站长；审核结果（通过 / 拒绝及原因）邮件通知投稿人；发信状态全程可感知，9 类常见 SMTP 错误翻译为中文结论并保留原始错误；管理端发信接口校验管理员会话、锁死单收件人（无开放中继）、CORS 收紧为 `*.lrcshare.com`；审核邮件在整条发布链成功后才发送，杜绝中途失败重试导致的重发；后台邮件日志页可查每封邮件的发送结果
- **账号 / 投稿 / 评论函数**：Better Auth 主入口（`/api/auth/*`）、本人资料 / 我的投稿 / 换绑邮箱（`/api/account/*`）、登录投稿写入（`/api/submissions/create`）、账号评论（`/api/comments`）、邀请激活 / 邮箱短链验证 / 密码重置短链，以及后台账号 / 认证用户 / 评论管理（`/api/admin/*`）
- **后台数据读写**：`POST /api/admin/data`（[admin-data.mjs](netlify/functions/admin-data.mjs)）是管理后台唯一的数据库出入口——服务端确认会话属于站长（`is_owner`）后，用只存在于服务器的服务角色凭据执行查询与写入，表名与库端函数都有白名单；浏览器侧只有 `src/lib/adminDb.ts` 一个客户端，不再持有任何后台数据凭据
- **音乐链路**：三平台链接识别（`/api/resolve-music`）、实时播放换链（`/api/music-stream`）、网易云逐句歌词（`/api/music-lyric`）
- 账号函数连生产 Supabase 的 identity 账号库（`AUTH_DATABASE_URL` PG Pooler + `AUTH_DB_SCHEMA=identity`），与业务库隔离；站长与普通用户共用同一套账号体系，管理资格由 `identity.auth_user.is_owner` 判定

## 技术栈

| 分类 | 技术 / 版本 |
| ---- | ----------- |
| 框架 | Vue 3.5 · Vue Router 5.2 · Pinia 4.0 |
| 语言 / 构建 | TypeScript 5.9 · Vite 8.2 · vite-ssg 28.3 |
| UI / 样式 | Element Plus 2.14 · Tailwind CSS 4.3 · unplugin-icons · @unhead/vue 2 |
| 数据 | Supabase JS 2.112（Postgres + Auth + RLS + RPC） |
| 账号认证 | Better Auth（邮箱密码 + 两步验证 + 邀请激活，服务端会话 cookie 跨子域） |
| 音乐播放 | @meting/core 1.6（网易云解析）· YouTube / SoundCloud 嵌入 SDK |
| 开放 API / 同步 | 自建 Node 22 运行时（复用同一份 open-api 实现）· Nginx 反代 · mTLS |
| 文档 | VitePress 1.6 |
| 服务端函数 | Netlify Functions · Nodemailer 7 |
| 安全 | isomorphic-dompurify 3（SSR/CSR 同构 XSS 消毒）· Cloudflare Turnstile（注册人机验证） |
| 其他 | marked 18（Markdown）· pinyin-pro 3.29（拼音分组）· fflate 0.8（ZIP）· @vueuse/core 14 · @xmldom/xmldom |
| TTML 解析 | [@applemusic-like-lyrics/ttml](https://github.com/amll-dev/applemusic-like-lyrics)（AMLL 官方，AGPL-3.0） |

## 快速开始

```bash
npm install
cp .env.example .env   # 填入 Supabase 地址与 anon key
npm run dev            # 前台
npm run docs:dev       # API 文档站（可选）
```

环境变量说明见 [.env.example](.env.example)：

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`：Supabase 项目凭据（anon key 为公开密钥）
- `VITE_MAIL_BASE`：Netlify 函数站基地址（邮件通知 + 音乐识别取链 + 账号/投稿/评论函数），生产指向 `https://mail.lrcshare.com`，留空则跳过邮件通知
- `VITE_AUTH_BASE`：账号认证函数 Origin（Better Auth）；同域部署留空，跨子域指向 `https://mail.lrcshare.com`
- `VITE_TURNSTILE_SITE_KEY`：注册人机验证 site key（缺失时构建提前报错）
- `VITE_IMAGE_BACKUP_URL`：图片灾备转存服务**完整端点**（必须写到路径，不能只写域名），生产为 `https://lrcshare.com/api/image-backup`；写成裸域名会被当成站点根路径 POST 而返回 405 `method not allowed`（客户端已做兜底拼接）。留空则跳过自动转存
- OSS / SMTP / service_role 等服务端密钥仅配置在云端，不入库不下发

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 前台本地开发 |
| `npm run build` | vite-ssg 预渲染构建（构建时直读数据库生成全部实体页） |
| `npm run preview` | 预览前台构建产物 |
| `npm run type-check` | vue-tsc 类型检查 |
| `npm run docs:dev` / `docs:build` / `docs:preview` | API 文档站开发 / 构建 / 预览 |
| `npm run changelog:sync` | 更新日志同步：`src/data/changelog.ts` → `CHANGELOG.md`（通常无需手跑——提交含 changelog.ts 时 git pre-commit 钩子自动执行，钩子由 postinstall 自动启用） |
| `node scripts/backup-images.mjs` | OSS 图片灾备存量回填 / 异常补救（日常新增图片自动转存，无需手跑） |

## 部署架构

```
访客浏览器
   │  HTTPS（Nginx 80/443）
   ▼
自建 VPS · lrcshare.com ◄── GitHub Actions：push 到 main → rsync 源码 → SSH 触发服务器本地构建并重启
   │  ├─ SSR 路由：proxy_pass 127.0.0.1:3100（vite-ssg 预渲染 + 运行时渲染）
   │  └─ 其余：/srv/lrcshare/prod 静态产物（1690+ 页 SSG）
   │
   ├─► Supabase（Postgres / Auth / RLS / RPC）——主数据源
   │     └─ identity schema——Better Auth 账号库（与 public 业务隔离）
   │
   ├─► 自建 Node 运行时 · open-api（api.lrcshare.com）——开放 API，进程内缓存 + 配额与用量入库
   ├─► VitePress 文档站（静态产物由 open-api 网关的 /docs 直接读取）
   │
   ├─► Netlify Functions 函数站（mail.lrcshare.com / VITE_MAIL_BASE）：
   │     ├─ /api/auth/*          Better Auth 账号主入口（注册/登录/会话/重置）
   │     ├─ /api/account/*       本人资料/我的投稿/换绑邮箱
   │     ├─ /api/submissions/create  登录投稿写入（校验会话与归属）
   │     ├─ /api/comments        账号评论（发表/回复/点赞/删除）
   │     ├─ /api/admin/*         后台账号/认证用户/评论管理
   │     ├─ /api/mailer          投稿/审核邮件
   │     ├─ /api/resolve-music   三平台链接识别（标题/艺人/封面/专辑曲目）
   │     ├─ /api/music-stream    实时播放换链（公益 Meting 优先，官方接口回退）
   │     └─ /api/music-lyric     网易云逐句歌词实时获取（不入库）
   │
   ├─► 阿里云函数计算 FC（VITE_IMAGE_BACKUP_URL，上海·与 OSS 同地域）：
   │     └─ image-backup         外链图片转存阿里云 OSS（仅管理员，Netlify 美国节点抓 B站失败故迁国内）
   │
   └─► 阿里云 OSS（lrcshare 桶，backup/ 前缀）——图片灾备源，SHA-256 内容寻址公共读
```

各部分部署要点：

- **主站（VPS + Nginx）**：push 到 main 后由 [.github/workflows/deploy.yml](.github/workflows/deploy.yml) 或服务器上的 `lrcshare-auto-pull.timer`（每 2 分钟比对 main 与 `DEPLOYED_COMMIT`）触发 `deploy.sh`：`npm ci` → SSG → `build:client` → `build:server` → 发布 `/srv/lrcshare/prod` → 重启 `lrcshare-api` / `lrcshare-web`。**构建必须在服务器上完成**，SSG 要抓内网 PostgREST
- **云函数与开放 API**：同一台 VPS 上的 `lrcshare-api`（`deploy/server.mjs` 适配 `netlify/functions`，监听 `127.0.0.1:3000`），Nginx 反代主站 `/api/*` 与 `api.lrcshare.com`；开放 API 源码 `deploy/open-api.mjs`，进程内缓存 + 配额与用量入库
- **API 文档站**：`npm run docs:build` 产出 `docs/.vitepress/dist`，由开放 API 网关的 `/docs/` 直接读本地静态
- **数据库**：自建 Postgres（库名 `lrcshare_prod`）+ PostgREST + GoTrue，Docker 管理；账号库在 `identity` schema，凭据存于服务器 `/etc/lrcshare/*.env`
- **图片灾备转存**：与主站同一进程的 `POST /api/image-backup`（[image-backup.mjs](netlify/functions/image-backup.mjs)，复用 `_lib/oss.mjs`），管理员 JWT 鉴权、匿名不可调用；需在服务器 `/etc/lrcshare/api.env` 配置 `OSS_REGION` / `OSS_BUCKET` / `OSS_ACCESS_KEY_ID` / `OSS_ACCESS_KEY_SECRET`（密钥只存服务端，不入仓库、不下发浏览器）；`cloud-fn/image-backup/` 为早期阿里云 FC 版本，已停用
- **数据库变更**：迁移脚本存于 `sql/`，一律单事务、幂等（`IF NOT EXISTS` / `CREATE OR REPLACE` / 先 DROP 再建）；RPC 显式声明列清单、显式 REVOKE anon 执行权

## 目录结构

```
├── .github/workflows/   # deploy.yml：push → rsync 源码到 VPS → SSH 触发服务器本地构建与重启
├── cloudflare/          # open-api（开放 API）· shared/（三端共享语言规则）
├── cloud-fn/            # 阿里云函数计算：image-backup（图片灾备转存）· netease-stream（网易云取链·SCF备用）
├── docs/                # API 文档站（VitePress → api.lrcshare.com/docs/）
│   ├── api/             # 六组端点文档 + 数据对象字段表
│   └── guide/           # 快速开始 / Lyrico 集成教程
├── netlify/
│   ├── functions/       # mailer / resolve-music / music-stream / music-lyric · auth / account-* / submission-create / comments / invite-accept / email-link-verify / password-reset-short / admin-*
│   └── functions/_lib/  # oss.mjs（转存/SHA-256 寻址）· netease-public.mjs（公益 Meting）
├── public/              # robots.txt 等静态文件
├── scripts/             # changelog 同步 · git 钩子安装 · OSS 回填
├── sql/                 # 数据库迁移脚本 + 架构演进文档（站内 /docs 数据源）
├── src/
│   ├── assets/icons/    # 社交/平台 SVG 图标
│   ├── components/      # admin / common / contributor / layout / music / song / submit · auth / account / comments
│   ├── composables/     # useSSGData（SSG 数据复用/灾备重拉）· useAdminAuth · useUserAuth · useBusuanzi
│   ├── data/            # changelog.ts（更新日志单一数据源）
│   ├── layouts/         # DefaultLayout（前台）/ AccountLayout（用户中心与后台共用外壳）
│   ├── lib/             # api / adminApi / adminNav（后台菜单唯一数据源）/ supabase（灾备 fetch）/ imageSource / lyricLines / musicPlayerApi · authClient / userApi / comments 等
│   ├── router/          # 前台 + /admin 路由与登录守卫
│   ├── stores/          # musicPlayer（全局播放器）· ui
│   ├── styles/          # 全局样式
│   └── views/           # 前台 20+ 页面（含 auth 注册登录 / account 用户中心）+ admin 17 个后台页
├── verify-ssg.mjs       # SSG 构建校验脚本
├── netlify.toml         # Netlify 函数站配置（主站不部署在这里）
└── vite.config.ts       # vite-ssg 配置（includedRoutes 构建时从库拉实体清单）
```

## 数据库演进

`sql/` 目录同时存放**可执行迁移**（`.sql`，单事务幂等）与历史架构演进文档（`.md`，早期手写，现已不再站内渲染，仅作仓库内存档）。数据库的「当前结构 + 变更历史」统一在 [lrcshare.com/schema](https://lrcshare.com/schema) 查看：左侧是每次部署前从生产库直读导出的表 / 字段 / 主键 / 索引 / 外键 / 函数，用力导向图摆放（有外键的表互相吸引成簇、7 个业务域各自配色、函数默认显示并以虚线连到它操作的表），点节点看外键邻居、相关函数与列清单；右侧是从各脚本头部的「背景 / 为什么改 / 改了什么 / 影响面」注释与 git 历史自动提取的变更时间线，点条目即在图上点亮该次改动涉及的表与函数。脚本头部注释即该脚本唯一的开发文档，不再另写 `.md`。

历史脚本一览：01–25 每号含可执行迁移（`.sql`）与架构演进文档（`.md`）：01 贡献者关系中间表 · 02 搜索演进 · 03 口令拆表 · 04 歌词行表 · 05 多版本与 TTML Hub · 06 歌词写入事务化与语言治理 · 07 投稿与邮件 · 08 联系方式与外链 · 09 安全加固总纲 · 10 时长统一 · 11 贡献者账号合并 · 12 歌曲分享体系 · 13 分享平台收窄三家 · 14 合并联动歌曲分享 · 15 限时推荐位 · 16 公开联系方式意愿 · 17 投稿资料更新意愿 · 18 专辑封面迁移 B站图床 · 19 图片灾备加列 · 20 灾备 RPC 补列 · 21 API Key 鉴权 · 22 管理员 RLS 收紧 · 23 IP 黑名单 · 24 API Key 明文存档 · 25 移除 TTML Hub 同步

26 起为安全加固与账号体系迁移脚本（`.sql`，单事务幂等）：26 投稿状态锁定 · 27 SECDEF 函数锁定 · 28 投稿归属与 anon INSERT 收紧 · 29 Better Auth Neon（v4 测试库）· 30 v4 恢复授权 · 31 认证邮件短链（并入 32）· 32 Better Auth Supabase identity 账号库 · 33 账号评论 · 34 账号资料列 · 35 贡献者账号迁移（预建 43 账号）· 36 贡献者账号只读审计 · 37 贡献者邀请激活 · 38 双因子 · 39 账号目录加列回填 · 40 公开贡献者函数 · 41 贡献者外键退役 · 42 贡献者表归档 · 43 账号目录函数 v2 · 44 邀请邮件直达 · 45 昵称唯一 · 52 投稿自助修改/删除（type / target_song_id / deleted_at / deleted_from_status）· 53 分享垃圾箱 RLS · 54 分享垃圾箱去重 · 55 修改申请按版本唯一索引 · 56–59 公开贡献者/后台检索相关 · 60 后台歌曲按歌词贡献者筛选 · 61 时长毫秒三位（normalize_duration 保留 1–3 位小数并补 3 位毫秒，不再丢弃）。29/30 仅 v4 测试环境，生产跳过；生产按「32→33→34→37→38→44→45→35→36→39→40→43→合 main→28 REVOKE→41→42」顺序执行，52–55 随 V4 上线执行。

### 数据库灾备

`db/` 目录存放 schema 自动导出相关文件：`export_schema.sql`（在 Supabase 运行一次，创建 `export_schema()` 函数，导出 public）、`export_identity_schema.sql`（创建 `export_identity_schema()` 函数，导出 identity 账号库建表/RLS/授权）与 `schema.sql`（自动生成的完整 schema，含建表/RLS/RPC/触发器，git 跟踪）。灾备脚本位于 `scripts/`（`db-dump.mjs` / `db-pull.mjs` / `db-restore.mjs`），覆盖 public 全部业务表（含 comments、comment_likes、api_keys、banned_ips）；配置 `IDENTITY_DATABASE_URL`（pg 连接串）后 identity 账号库随同一备份包导出与恢复，未配置时明确跳过并告警。CI 工作流位于 `.github/workflows/`（`db-backup.yml` 每周 OSS 冷备、`db-sync.yml` 每小时热备同步）。详见 `运维手册.md`。

## 更新日志

完整历史见 [CHANGELOG.md](./CHANGELOG.md)，主站浏览版（按日期归档、可折叠展开）：[lrcshare.com/changelog](https://lrcshare.com/changelog)

## 赞助 / 支持

如果 LrcShare 对你有帮助，可以通过爱发电支持本站的持续运营：
👉 [https://afdian.com/a/x2ispanda](https://afdian.com/a/x2ispanda)

## 联系

发现问题可通过关于页面联系站长，或在任意歌曲页评论区留言。

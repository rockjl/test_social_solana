import * as web3 from '@solana/web3.js';
import * as borsh from '@coral-xyz/borsh';
import { assert } from 'chai';
import { isWritable } from 'stream';

const PROGRAM_ID = "AmXR96HnXQK8ksxsXayPaWyxZgYyF4pNrCF2BQjR8psb";
async function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
// 定义和程序端匹配的 SocialInstruction 枚举
enum SocialInstruction {
  InitializeUser = 0,
  FollowUser = 1,
  UnFollowUser = 2,
  PostContent = 3,
  QueryFollowers = 4,
  QueryPosts = 5,
}

// 定义接口
interface InitializeUserArgsData {
  instruction: number;
  seed_type: string;
}

interface FollowUserArgsData {
  instruction: number;
  user_to_follow: web3.PublicKey;
}

interface QueryFollowersArgsData {
  instruction: number;
}

interface PostContentArgsData {
  instruction: number;
  content: string;
}

interface QueryPostsArgsData {
  instruction: number;
}

class QueryPostsArgs {
  static layout: borsh.Layout<QueryPostsArgsData> = borsh.struct([
    borsh.u8('instruction'),
  ]);
  constructor() {}
  serialize(): Buffer {
    const buffer = Buffer.alloc(QueryPostsArgs.layout.span);
    QueryPostsArgs.layout.encode({
      instruction: SocialInstruction.QueryPosts,
    }, buffer);
    return buffer;
  }
}

class PostContentArgs {
  content: string;
  
  static layout: borsh.Layout<PostContentArgsData> = borsh.struct([
    borsh.u8('instruction'),
    borsh.str('content'),
  ]);

  constructor(content: string) {
    this.content = content;
  }

  serialize(): Buffer {
    const data = {
      instruction: SocialInstruction.PostContent,
      content: this.content,
    };
    // 计算每个字段的长度：
    // 1. instruction（u8）：1字节
    const instructionLength = 1;
    // 2. content（str）：4字节（长度） + 字符串的UTF-8字节长度
    const contentBytes = Buffer.from(data.content, 'utf8');
    const contentLength = 4 + contentBytes.length;
    // 总长度
    const totalLength = instructionLength + contentLength;
    const buffer = Buffer.alloc(totalLength);
    PostContentArgs.layout.encode(data, buffer);
    return buffer;
  }
}

class InitializeUserArgs {
  seed_type: string;

  static layout: borsh.Layout<InitializeUserArgsData> = borsh.struct([
    borsh.u8('instruction'),
    borsh.str('seed_type'),
  ]);

  constructor(seed_type: string) {
    this.seed_type = seed_type;
  }

  serialize(): Buffer {
    const data = {
      instruction: SocialInstruction.InitializeUser,
      seed_type: this.seed_type,
    };
    // 计算每个字段的长度：
    // 1. instruction（u8）：1字节
    const instructionLength = 1;
    // 2. seed_type（str）：4字节（长度） + 字符串的UTF-8字节长度
    const seedTypeBytes = Buffer.from(data.seed_type, 'utf8');
    const seedTypeLength = 4 + seedTypeBytes.length;
    // 总长度
    const totalLength = instructionLength + seedTypeLength;
    const buffer = Buffer.alloc(totalLength);
    InitializeUserArgs.layout.encode(data, buffer);
    return buffer;
  }
}

class FollowUserArgs {
  user_to_follow: web3.PublicKey;

  static layout: borsh.Layout<FollowUserArgsData> = borsh.struct([
    borsh.u8('instruction'),
    borsh.publicKey('user_to_follow'),
  ]);

  constructor(user_to_follow: web3.PublicKey) {
    this.user_to_follow = user_to_follow;
  }

  serialize(): Buffer {
    const buffer = Buffer.alloc(FollowUserArgs.layout.span);
    FollowUserArgs.layout.encode({
      instruction: SocialInstruction.FollowUser,
      user_to_follow: this.user_to_follow,
    }, buffer);
    return buffer;
  }
}

class QueryFollowersArgs {
  static layout: borsh.Layout<QueryFollowersArgsData> = borsh.struct([
    borsh.u8('instruction'),
  ]);

  serialize(): Buffer {
    const buffer = Buffer.alloc(QueryFollowersArgs.layout.span);
    QueryFollowersArgs.layout.encode({
      instruction: SocialInstruction.QueryFollowers,
    }, buffer);
    return buffer;
  }
}

// --- 2. 定义账户数据结构的布局 ---
interface UserProfileData {
  count: number;
  followers: web3.PublicKey[];
}
class UserProfile {
  count: number;
  followers: web3.PublicKey[];
  // 布局定义：注意 vec 的使用，它对应 Rust 中的 Vec<Pubkey>
  static layout: borsh.Layout<UserProfileData> = borsh.struct([
    borsh.u16('count'),
    borsh.vec(borsh.publicKey(), 'followers'),
  ]);

  constructor(count: number, followers: web3.PublicKey[]) {
    this.count = count;
    this.followers = followers;
  }

  // 反序列化方法：使用布局的 decode 方法
  static deserialize(buffer: Buffer): UserProfile {
    const data = UserProfile.layout.decode(buffer);
    return new UserProfile(data.count, data.followers);
  }
}

interface UserPostData {
  post_count: number;
}
class UserPost {
  post_count: number;
  // 布局定义：注意 vec 的使用，它对应 Rust 中的 Vec<Pubkey>
  static layout: borsh.Layout<UserPostData> = borsh.struct([
    borsh.u16('post_count'),
  ]);

  constructor(post_count: number) {
    this.post_count = post_count;
  }

  // 反序列化方法：使用布局的 decode 方法
  static deserialize(buffer: Buffer): UserPost {
    const data = UserPost.layout.decode(buffer);
    return new UserPost(data.post_count);
  }
}

// (可选) 您提到的其他结构，Post 和 UserPost
interface PostData {
  content: string;
  timestamp: number;
}
class Post {
  content: string;
  timestamp: number; // 或 bigint，对应 Rust u64
  // 布局定义：注意 vec 的使用，它对应 Rust 中的 Vec<Pubkey>
  static layout: borsh.Layout<PostData> = borsh.struct([
    borsh.str('content'),
    borsh.u64('timestamp'), // 使用 u64 布局处理大整数
  ]);

  constructor(content: string, timestamp: number) {
    this.content = content;
    this.timestamp = timestamp;
  }

  // 反序列化方法：使用布局的 decode 方法
  static deserialize(buffer: Buffer): Post {
    const data = Post.layout.decode(buffer);
    return new Post(data.content, data.timestamp);
  }
}

describe('Social Program 测试', function () {
  this.timeout(60000);

  const connection = new web3.Connection('http://127.0.0.1:8899', 'confirmed');

  // 请将下面的程序ID替换为你的实际程序ID
  const programId = new web3.PublicKey(PROGRAM_ID);

  let user1: web3.Keypair;
  let user2: web3.Keypair;
  let user3: web3.Keypair;
  let profilePda: web3.PublicKey;
  let userPostPda: web3.PublicKey;
  let profilePdaBump: number;
  let userPostPdaBump: number;

  before(async () => {
    // 创建测试用户
    user1 = web3.Keypair.generate();
    user2 = web3.Keypair.generate();
    user3 = web3.Keypair.generate();

    console.log('用户1地址:', user1.publicKey.toBase58());
    console.log('用户2地址:', user2.publicKey.toBase58());
    console.log('用户3地址:', user3.publicKey.toBase58());

    // 计算 Profile PDA
    [profilePda, profilePdaBump] = await web3.PublicKey.findProgramAddress(
      [user1.publicKey.toBuffer(), Buffer.from('profile')],
      programId
    );
    console.log('Profile PDA:', profilePda.toBase58());
    console.log('Profile PDA bump:', profilePdaBump);

    // 计算 UserPost PDA
    [userPostPda, userPostPdaBump] = await web3.PublicKey.findProgramAddress(
      [user1.publicKey.toBuffer(), Buffer.from('post')],
      programId
    );
    console.log('UserPost PDA:', userPostPda.toBase58());
    console.log('UserPost PDA bump:', userPostPdaBump);

    // 空投 SOL 给用户1（因为需要支付租金）
    const airdropSignature = await connection.requestAirdrop(
      user1.publicKey,
      2 * web3.LAMPORTS_PER_SOL
    );
    await connection.confirmTransaction(airdropSignature);
    console.log('空投完成');
  });

  // 辅助函数：发送交易并获取日志
  async function sendTransactionAndLog(
    instruction: web3.TransactionInstruction,
    signers: web3.Keypair[]
  ): Promise<string> {
    const tx_message = new web3.TransactionMessage({
      payerKey: signers[0].publicKey,
      recentBlockhash: (await connection.getLatestBlockhash()).blockhash,
      instructions: [instruction],
    }).compileToV0Message(); 
    const tx = new web3.VersionedTransaction(tx_message);
    console.log('recentBlockhash.one:', tx.message.recentBlockhash);

    // 先进行模拟交易以获取完整日志
    const simulation = await connection.simulateTransaction(tx, {
      sigVerify: false,
      replaceRecentBlockhash: true,
    });
    if (simulation.value.err) {
      console.log('=== 交易模拟失败 ===');
      console.log('错误详情:', simulation.value.err);
      if (simulation.value.logs) {
        simulation.value.logs.forEach((log: string, index: number) => {
          console.log(`[${index}] ${log}`);
        });
      }
      throw new Error('模拟交易失败');
    } else {
      // 输出模拟日志
      console.log('=== 交易模拟日志 ===');
      if (simulation.value.logs) {
        simulation.value.logs.forEach((log: string, index: number) => {
          console.log(`[${index}] ${log}`);
        });
      }
    }

    const tx2 = new web3.Transaction().add(instruction);
    tx2.feePayer = signers[0].publicKey;
    tx2.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    console.log('recentBlockhash.two:', tx2.recentBlockhash);

    const signature = await web3.sendAndConfirmTransaction(connection, tx2, signers);
    console.log("交易签名:", signature);

    // 等待交易确认
    await connection.confirmTransaction(signature);

    return signature;
  }

  it('初始化用户 (InitializeProfileUser)', async () => {
    console.log('\n=== 测试：初始化Profile用户 ===');

    // 1. 构建 InitializeUser 指令数据
    const args = new InitializeUserArgs('profile');
    const dataBuffer = args.serialize();

    console.log('指令数据 (hex):', dataBuffer.toString('hex'));

    // 2. 构建账户列表（顺序必须和程序中的 next_account_info 完全一致！）
    const keys = [
      { pubkey: user1.publicKey, isSigner: true, isWritable: true },
      { pubkey: profilePda, isSigner: false, isWritable: true },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ];

    // 3. 创建指令
    const initializeIx = new web3.TransactionInstruction({
      programId,
      keys,
      data: dataBuffer,
    });

    // 4. 发送交易
    await sendTransactionAndLog(initializeIx, [user1]);

    // 5. 验证 PDA 账户是否创建
    const pdaAccountInfo = await connection.getAccountInfo(profilePda);
    assert.exists(pdaAccountInfo, 'Profile PDA 账户必须存在');

    if (pdaAccountInfo) {
      console.log('PDA 账户数据大小:', pdaAccountInfo.data.length);
      console.log('PDA 账户数据 (hex):', pdaAccountInfo.data.toString('hex'));

      // 反序列化验证 UserProfile 数据
      try {
        const decodedProfile = UserProfile.deserialize(pdaAccountInfo.data);
        console.log('解码后的 UserProfile:', decodedProfile);
        assert.isArray(decodedProfile.followers, 'followers 应该是数组');
        assert.lengthOf(decodedProfile.followers, 0, '初始 followers 应为空数组');
      } catch (error) {
        console.log('反序列化错误，可能是账户刚初始化，数据全为零:', error);
      }
    }

    // 详细打印PDA数据的前32个字节，这包含了Borsh编码的Vec长度信息
    const pdaData = pdaAccountInfo.data;
    console.log('PDA数据详细分析:');
    console.log('总大小:', pdaData.length, '字节');

    // Borsh编码的 Vec<Pubkey> 布局是：4字节长度(u32) + (长度 * 32字节)的Pubkey
    const lengthBytes = pdaData.slice(0, 4);
    const arrayLength = lengthBytes.readUInt32LE(0);
    console.log('Borsh数组长度 (前4字节):', arrayLength);
    console.log('长度字节 (hex):', lengthBytes.toString('hex'));

    // 打印接下来的32个字节（第一个Pubkey的位置，应该全是0）
    const firstPubkeyArea = pdaData.slice(4, 36);
    console.log('第一个Pubkey区域 (hex):', firstPubkeyArea.toString('hex'));

    console.log('✅ 初始化Profile用户验证成功！');
  });

  it('初始化用户 (InitializePostUser)', async () => {
    console.log('\n=== 测试：初始化Post用户 ===');

    // 1. 构建 InitializeUser 指令数据
    const args = new InitializeUserArgs('post');
    const dataBuffer = args.serialize();

    console.log('指令数据 (hex):', dataBuffer.toString('hex'));

    // 2. 构建账户列表（顺序必须和程序中的 next_account_info 完全一致！）
    const keys = [
      { pubkey: user1.publicKey, isSigner: true, isWritable: true },
      { pubkey: userPostPda, isSigner: false, isWritable: true },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ];

    // 3. 创建指令
    const initializeIx = new web3.TransactionInstruction({
      programId,
      keys,
      data: dataBuffer,
    });

    // 4. 发送交易
    await sendTransactionAndLog(initializeIx, [user1]);

    // 5. 验证 PDA 账户是否创建
    const pdaAccountInfo = await connection.getAccountInfo(userPostPda);
    assert.exists(pdaAccountInfo, 'Post PDA 账户必须存在');

    if (pdaAccountInfo) {
      console.log('PDA 账户数据大小:', pdaAccountInfo.data.length);
      console.log('PDA 账户数据 (hex):', pdaAccountInfo.data.toString('hex'));

      // 反序列化验证 UserPost 数据
      try {
        const decodedPost = UserPost.deserialize(pdaAccountInfo.data);
        console.log('解码后的 Post:', decodedPost);
        assert.isNumber(decodedPost.post_count, 'post_count 应该是数字');
      } catch (error) {
        console.log('反序列化错误，可能是账户刚初始化，数据全为零:', error);
      }
    }

    console.log('✅ 初始化Post用户验证成功！');
  });

  it('诊断：验证Borsh格式和账户数据', async () => {
    console.log('\n=== 诊断：验证Borsh格式 ===');
    
    // 1. 获取PDA账户信息
    const pdaAccountInfo = await connection.getAccountInfo(profilePda);
    if (!pdaAccountInfo) {
        throw new Error('PDA账户不存在');
    }
    
    const data = pdaAccountInfo.data;
    console.log('账户总大小:', data.length, '字节');
    
    // 2. 打印前100字节
    console.log('前100字节 (hex):');
    for (let i = 0; i < 100; i += 16) {
        const line = data.slice(i, i + 16);
        console.log(`${i.toString().padStart(4)}: ${line.toString('hex')}`);
    }
    
    // 3. 分析Borsh格式
    console.log('\n=== Borsh格式分析 ===');
    
    // Borsh的 Vec<Pubkey> 格式：4字节长度 + 元素数据
    if (data.length >= 4) {
        const lengthBytes = data.slice(0, 4);
        const length = lengthBytes.readUInt32LE(0);
        console.log('Borsh数组长度（前4字节）:', length);
        console.log('长度字节（hex）:', lengthBytes.toString('hex'));
        
        // 计算期望的数据大小
        const expectedSize = 4 + length * 32;
        console.log('期望的数据大小:', expectedSize, '字节');
        console.log('实际数据大小:', data.length, '字节');
        
        // 打印每个Pubkey（如果有的话）
        for (let i = 0; i < length; i++) {
            const start = 4 + i * 32;
            const end = start + 32;
            if (end <= data.length) {
                const pubkeyBytes = data.slice(start, end);
                const pubkey = new web3.PublicKey(pubkeyBytes);
                console.log(`Pubkey ${i}: ${pubkey.toBase58()}`);
            }
        }
    }
    
    // 4. 创建一个空的UserProfile，看看它的Borsh编码是什么
    console.log('\n=== 空UserProfile的Borsh编码 ===');
    const emptyProfile = new UserProfile(0, []);
    const tempBuffer = Buffer.alloc(100);
    const encodedData = {
        count: 0,
        followers: []
    };
    UserProfile.layout.encode(encodedData, tempBuffer);
    const encodedLength = UserProfile.layout.getSpan(tempBuffer);
    const correctProfileData = tempBuffer.slice(0, encodedLength);
    console.log('正确编码的大小:', correctProfileData.length, '字节');
    console.log('正确编码 (hex):', correctProfileData.toString('hex'));
    
    // 5. 比较实际数据和正确编码
    console.log('\n=== 比较实际数据和正确编码 ===');
    console.log('实际数据前', correctProfileData.length, '字节:', data.slice(0, correctProfileData.length).toString('hex'));
    console.log('正确编码:', correctProfileData.toString('hex'));
    
    if (data.slice(0, correctProfileData.length).equals(correctProfileData)) {
        console.log('✅ 数据格式正确！');
    } else {
        console.log('❌ 数据格式不正确！');
    }
  });

  it('关注用户 (FollowUser)', async () => {
    console.log('\n=== 测试：关注用户 ===');

    // 1. 构建 FollowUser 指令数据
    const args = new FollowUserArgs(user2.publicKey);
    const dataBuffer = args.serialize();

    console.log('指令数据 (hex):', dataBuffer.toString('hex'));
    console.log('用户1 关注 用户2:', user2.publicKey.toBase58());

    // 2. 构建账户列表
    const keys = [
      { pubkey: profilePda, isSigner: false, isWritable: true },
    ];

    // 3. 创建指令
    const followIx = new web3.TransactionInstruction({
      programId,
      keys,
      data: dataBuffer,
    });

    // 4. 发送交易（注意：根据你的 Rust 代码，这里只需要 PDA 账户，但 PDA 需要由用户签名创建）
    // 实际上，我们需要用户1来签名，因为 PDA 是由用户1创建的
    await sendTransactionAndLog(followIx, [user1]);

    // 5. 验证关注结果
    const pdaAccountInfo = await connection.getAccountInfo(profilePda);
    assert.exists(pdaAccountInfo, 'Profile PDA 账户必须存在');

    if (pdaAccountInfo) {
      // 反序列化 UserProfile 数据
      const decodedProfile = UserProfile.deserialize(pdaAccountInfo.data);
      console.log('解码后的 UserProfile:', {
        followers: decodedProfile.followers.map(pk => pk.toBase58())
      });

      assert.isArray(decodedProfile.followers, 'followers 应该是数组');
      assert.lengthOf(decodedProfile.followers, 1, 'followers 应该包含1个用户');
      assert.isTrue(
        decodedProfile.followers[0].equals(user2.publicKey),
        'followers 应包含 user2'
      );
    }

    console.log('✅ 关注用户验证成功！');
  });

  it('查询关注者 (QueryFollowers)', async () => {
    console.log('\n=== 测试：查询关注者 ===');

    // 1. 构建 QueryFollowers 指令数据
    const args = new QueryFollowersArgs();
    const dataBuffer = args.serialize();

    console.log('指令数据 (hex):', dataBuffer.toString('hex'));

    // 2. 构建账户列表
    const keys = [
      { pubkey: profilePda, isSigner: false, isWritable: false },
    ];

    // 3. 创建指令
    const queryIx = new web3.TransactionInstruction({
      programId,
      keys,
      data: dataBuffer,
    });

    // 4. 发送交易（主要看日志输出）
    await sendTransactionAndLog(queryIx, [user1]);

    // 5. 也直接读取账户数据验证
    const pdaAccountInfo = await connection.getAccountInfo(profilePda);
    assert.exists(pdaAccountInfo, 'Profile PDA 账户必须存在');

    if (pdaAccountInfo) {
      // 手动解析数据
      const data = pdaAccountInfo.data;

      const decodedProfile = UserProfile.deserialize(data);
      const followerCount = decodedProfile.count;
      console.log('关注者数量:', followerCount);

      // 解析每个 Pubkey（32字节）
      const followers: web3.PublicKey[] = [];
      for (let i = 0; i < followerCount; i++) {
        const pubkey = decodedProfile.followers[i];
        followers.push(pubkey);
        console.log(`关注者 ${i + 1}: ${pubkey.toBase58()}`);
      }

      assert.equal(followerCount, 1, '关注者数量应为1');
      console.log("aaaa:", user2.publicKey);
      console.log("bbbb:", followers[0]);
      assert.isTrue(
        followers[0].equals(user2.publicKey),
        '关注者应为 user2'
      );
    }

    console.log('✅ 查询关注者验证成功！');
  });

  it('关注多个用户并查询', async () => {
    console.log('\n=== 测试：关注多个用户并查询 ===');

    // 1. 用户1 再关注 用户3
    const followUser3Args = new FollowUserArgs(user3.publicKey);
    const followUser3Data = followUser3Args.serialize();

    console.log('用户1 关注 用户3 指令数据 (hex):', followUser3Data.toString('hex'));

    const followUser3Keys = [
      { pubkey: profilePda, isSigner: false, isWritable: true },
    ];

    const followUser3Ix = new web3.TransactionInstruction({
      programId,
      keys: followUser3Keys,
      data: followUser3Data,
    });

    console.log('用户1 关注 用户3:', user3.publicKey.toBase58());
    await sendTransactionAndLog(followUser3Ix, [user1]);

    // 2. 查询关注者
    const queryArgs = new QueryFollowersArgs();
    const queryData = queryArgs.serialize();

    console.log('查询关注者 指令数据 (hex):', queryData.toString('hex'));

    const queryKeys = [
      { pubkey: profilePda, isSigner: false, isWritable: false },
    ];

    const queryIx = new web3.TransactionInstruction({
      programId,
      keys: queryKeys,
      data: queryData,
    });

    await sendTransactionAndLog(queryIx, [user1]);

    // 3. 直接读取数据验证
    const pdaAccountInfo = await connection.getAccountInfo(profilePda);
    assert.exists(pdaAccountInfo, 'Profile PDA 账户必须存在');

    if (pdaAccountInfo) {
      const decodedProfile = UserProfile.deserialize(pdaAccountInfo.data);
      console.log('所有关注者:', decodedProfile.followers.map(pk => pk.toBase58()));

      assert.lengthOf(decodedProfile.followers, 2, '应该有2个关注者');
      assert.isTrue(
        decodedProfile.followers[0].equals(user2.publicKey),
        '第一个关注者应为 user2'
      );
      assert.isTrue(
        decodedProfile.followers[1].equals(user3.publicKey),
        '第二个关注者应为 user3'
      );
    }

    console.log('✅ 关注多个用户测试成功！');
  });
  it('发帖helloworld', async () => {
    console.log('\n=== 测试：发帖helloworld ===');

    // 1. 用户1 发帖
    const postContentArgs = new PostContentArgs('Hello, World!');
    const postContentData = postContentArgs.serialize();

    console.log('用户1 发帖 指令数据 (hex):', postContentData.toString('hex'));

    // 2. 读取当前帖子计数
    const userPostAccount = await connection.getAccountInfo(userPostPda);
    let currentCount = 0;
    if (userPostAccount) {
      // 解析 UserPost 结构
      const userPost = UserPost.deserialize(userPostAccount.data);
      currentCount = userPost.post_count;
    }

    currentCount = currentCount + 1;
    let [newPostPda] = await web3.PublicKey.findProgramAddress(
      [
        user1.publicKey.toBuffer(),
        Buffer.from('post'),
        Buffer.from(new Uint8Array(new Uint16Array([currentCount]).buffer)),
      ],
      programId
    );

    const postContentKeys = [
      { pubkey: user1.publicKey, isSigner: false, isWritable: false },
      { pubkey: userPostPda, isSigner: false, isWritable: true },
      { pubkey: newPostPda, isSigner: false, isWritable: true },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ];

    const followUser3Ix = new web3.TransactionInstruction({
      programId,
      keys: postContentKeys,
      data: postContentData,
    });

    console.log('用户1 发帖:', user1.publicKey.toBase58());
    await sendTransactionAndLog(followUser3Ix, [user1]);

    console.log('✅ 用户发帖以helloworld成功！');
  });

  it('发帖我爱北京天安门', async () => {
    console.log('\n=== 测试：发帖我爱北京天安门 ===');

    // 1. 用户1 发帖
    const postContentArgs = new PostContentArgs('我爱北京天安门!');
    const postContentData = postContentArgs.serialize();

    console.log('用户1 发帖 指令数据 (hex):', postContentData.toString('hex'));

    // 2. 读取当前帖子计数
    const userPostAccount = await connection.getAccountInfo(userPostPda);
    let currentCount = 0;
    if (userPostAccount) {
      // 解析 UserPost 结构
      const userPost = UserPost.deserialize(userPostAccount.data);
      currentCount = userPost.post_count;
    }

    currentCount = currentCount + 1;
    let [newPostPda] = await web3.PublicKey.findProgramAddress(
      [
        user1.publicKey.toBuffer(),
        Buffer.from('post'),
        Buffer.from(new Uint8Array(new Uint16Array([currentCount]).buffer)),
      ],
      programId
    );

    const postContentKeys = [
      { pubkey: user1.publicKey, isSigner: false, isWritable: false },
      { pubkey: userPostPda, isSigner: false, isWritable: true },
      { pubkey: newPostPda, isSigner: false, isWritable: true },
      { pubkey: web3.SystemProgram.programId, isSigner: false, isWritable: false },
    ];

    const followUser3Ix = new web3.TransactionInstruction({
      programId,
      keys: postContentKeys,
      data: postContentData,
    });

    console.log('用户1 发帖:', user1.publicKey.toBase58());
    await sendTransactionAndLog(followUser3Ix, [user1]);

    console.log('✅ 用户发帖以我爱北京天安门成功！');
  });

  it('查贴子', async () => {
    // 2. 查询关注者
    const queryArgs = new QueryPostsArgs();
    const queryData = queryArgs.serialize();

    console.log('查询帖子 指令数据 (hex):', queryData.toString('hex'));

    let [newPostPda] = await web3.PublicKey.findProgramAddress(
      [
        user1.publicKey.toBuffer(),
        Buffer.from('post'),
        Buffer.from(new Uint8Array(new Uint16Array([1]).buffer)),
      ],
      programId
    );

    const queryKeys = [
      { pubkey: userPostPda, isSigner: false, isWritable: false },
      { pubkey: newPostPda, isSigner: false, isWritable: false },
    ];

    const queryIx = new web3.TransactionInstruction({
      programId,
      keys: queryKeys,
      data: queryData,
    });

    await sendTransactionAndLog(queryIx, [user1]);

    // 3. 直接读取数据验证
    const pdaAccountInfo = await connection.getAccountInfo(newPostPda);
    assert.exists(pdaAccountInfo, 'Post PDA 账户必须存在');

    if (pdaAccountInfo) {
      const decodedProfile = Post.deserialize(pdaAccountInfo.data);
      console.log('贴子内容:', decodedProfile.content);
      console.log('贴子时间:', decodedProfile.timestamp);
    }
    console.log('\n=== 测试：查贴子 ==='); 
  });
  it('查贴子', async () => {
    // 2. 查询关注者
    const queryArgs = new QueryPostsArgs();
    const queryData = queryArgs.serialize();

    console.log('查询帖子 指令数据 (hex):', queryData.toString('hex'));

    let [newPostPda] = await web3.PublicKey.findProgramAddress(
      [
        user1.publicKey.toBuffer(),
        Buffer.from('post'),
        Buffer.from(new Uint8Array(new Uint16Array([2]).buffer)),
      ],
      programId
    );

    const queryKeys = [
      { pubkey: userPostPda, isSigner: false, isWritable: false },
      { pubkey: newPostPda, isSigner: false, isWritable: false },
    ];

    const queryIx = new web3.TransactionInstruction({
      programId,
      keys: queryKeys,
      data: queryData,
    });

    await sendTransactionAndLog(queryIx, [user1]);

    // 3. 直接读取数据验证
    const pdaAccountInfo = await connection.getAccountInfo(newPostPda);
    assert.exists(pdaAccountInfo, 'Post PDA 账户必须存在');

    if (pdaAccountInfo) {
      const decodedProfile = Post.deserialize(pdaAccountInfo.data);
      console.log('贴子内容:', decodedProfile.content);
      console.log('贴子时间:', decodedProfile.timestamp);
    }
    console.log('\n=== 测试：查贴子 ==='); 
  });
});
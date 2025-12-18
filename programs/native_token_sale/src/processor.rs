use crate::{instruction::SocialInstruction, state::*};
use borsh::{BorshDeserialize, BorshSerialize};
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    borsh1::try_from_slice_unchecked,
    clock::Clock,
    entrypoint::ProgramResult,
    program::invoke_signed,
    program_error::ProgramError,
    program_pack::Pack,
    rent::Rent,
    sysvar::Sysvar,
};
use solana_program::{msg, pubkey::Pubkey};
use solana_system_interface::instruction as system_instruction;
use spl_token::state::Mint;

// use std::str::FromStr;

pub struct Processor;

const MAX_FOLLOWER_SIZE: usize = 200;
const PUBKEY_SIZE: usize = 32;
const USER_PROFILE_SIZE: usize = 6;
const U16_SIZE: usize = 2;

const USER_POST_SIZE: usize = 8;

impl Processor {
    pub fn process_instruction(
        program_id: &Pubkey,
        accounts: &[AccountInfo],
        instruction_data: &[u8],
    ) -> ProgramResult {
        let instruction = SocialInstruction::try_from_slice(instruction_data)?;

        match instruction {
            SocialInstruction::InitializeUser { seed_type } => {
                Self::initialize_user(program_id, accounts, seed_type)
            }
            SocialInstruction::FollowUser { user_to_follow } => {
                Self::follow_user(accounts, user_to_follow)
            }
            SocialInstruction::UnFollowUser { user_to_unfollow } => {
                Self::unfollow_user(accounts, user_to_unfollow)
            }
            SocialInstruction::QueryFollowers => Self::query_followers(accounts),
            SocialInstruction::PostContent { content } => {
                Self::post_content(program_id, accounts, content)
            }
            SocialInstruction::QueryPosts => Self::query_posts(accounts),
        }
    }

    fn initialize_user(
        program_id: &Pubkey,
        accounts: &[AccountInfo],
        seed_type: String,
    ) -> ProgramResult {
        let account_info_iter = &mut accounts.iter();
        let user_account_info = next_account_info(account_info_iter)?;
        let pda_account = next_account_info(account_info_iter)?;
        let system_program = next_account_info(account_info_iter)?;

        let seed = match seed_type.as_str() {
            "profile" => "profile",
            "post" => "post",
            _ => return Err(ProgramError::InvalidArgument),
        };

        msg!("seed:{:?}", seed);

        let (pda, bump_seed) = Pubkey::find_program_address(
            &[user_account_info.key.as_ref(), seed.as_bytes()],
            program_id,
        );

        msg!("pda:{:?}", pda);

        msg!("pda_account.key.clone():{:?}", pda_account.key.clone());

        if pda != pda_account.key.clone() {
            return Err(ProgramError::InvalidArgument);
        }

        let rent = Rent::get()?;

        let space = match seed_type.as_str() {
            "profile" => computer_profile_number(MAX_FOLLOWER_SIZE),
            "post" => USER_POST_SIZE,
            _ => return Err(ProgramError::InvalidArgument),
        };

        let lamports = rent.minimum_balance(space);

        // 创建账户指令
        let create_account_ix = system_instruction::create_account(
            user_account_info.key,
            &pda,
            lamports,
            space as u64,
            program_id,
        );

        // 通过带签名的调用创建账户
        invoke_signed(
            &create_account_ix,
            &[
                user_account_info.clone(),
                pda_account.clone(),
                system_program.clone(),
            ],
            &[&[
                user_account_info.key.as_ref(),
                seed.as_bytes(),
                &[bump_seed],
            ]],
        )?;

        match seed_type.as_str() {
            "profile" => {
                let user_profile = UserProfile::new();

                // 先序列化到Vec
                let serialized = borsh::to_vec(&user_profile)?;

                // 获取账户数据的可变引用
                let account_data = &mut pda_account.try_borrow_mut_data()?;

                // 确保有足够空间
                if serialized.len() > account_data.len() {
                    msg!("serialized.len():{}", serialized.len());
                    msg!("account_data.len():{}", account_data.len());
                    return Err(ProgramError::InvalidAccountData);
                }

                // 写入序列化数据
                account_data[..serialized.len()].copy_from_slice(&serialized);
                msg!("账户数据实际大小: {} 字节", account_data.len());
                msg!(
                    "账户前16字节 (hex): {:02x?}",
                    &account_data[..std::cmp::min(16, account_data.len())]
                );
            }
            "post" => {
                let user_post = UserPost::new();
                user_post.serialize(&mut *pda_account.try_borrow_mut_data()?)?;
            }
            _ => return Err(ProgramError::InvalidArgument),
        };

        msg!("User initialized successfully.");
        Ok(())
    }

    fn follow_user(accounts: &[AccountInfo], user_to_follow: Pubkey) -> ProgramResult {
        let account_info_iter = &mut accounts.iter();
        let user_account_info = next_account_info(account_info_iter)?;

        msg!("=== Follow User Debug ===");
        msg!("Account key: {:?}", user_account_info.key);
        msg!(
            "Account data length: {:?}",
            user_account_info.data.borrow().len()
        );
        msg!("User to follow: {:?}", user_to_follow);

        let mut current_data = user_account_info.data.borrow_mut();

        // 记录原始数据（前64字节）
        msg!(
            "Current data (first 64 bytes): {:02x?}",
            &current_data[..std::cmp::min(64, current_data.len())]
        );

        // 尝试手动解析Borsh格式
        if current_data.len() >= 4 {
            let length_bytes = &current_data[0..4];
            let array_length = u16::from_le_bytes([
                length_bytes[0],
                length_bytes[1],
            ]);
            msg!("手动解析的Borsh数组长度: {}", array_length);

            // 计算期望的数据长度
            let expected_length = 4 + (array_length as usize) * 32;
            msg!("期望的数据长度: {} 字节", expected_length);
            msg!("实际数据长度: {} 字节", current_data.len());
        }

        let follower_count = u16::from_le_bytes([current_data[0], current_data[1]]) as usize;
        let total_len = computer_profile_number(follower_count);

        // 继续使用try_from_slice
        let mut user_profile = match UserProfile::try_from_slice(&current_data[..total_len]) {
            Ok(profile) => profile,
            Err(e) => {
                msg!("try_from_slice 失败: {:?}", e);
                return Err(ProgramError::InvalidAccountData);
            }
        };
        msg!("try_from_slice 也成功！");
        msg!("当前关注者数量: {}", user_profile.followers.len());

        // 添加新关注者
        user_profile.follow(user_to_follow);
        msg!("添加后关注者数量: {}", user_profile.followers.len());

        // 序列化
        let serialized = borsh::to_vec(&user_profile)?;
        msg!("序列化后的大小: {} 字节", serialized.len());

        current_data[..serialized.len()].copy_from_slice(&serialized);
        msg!("数据写入成功！");

        Ok(())
    }

    fn unfollow_user(accounts: &[AccountInfo], user_to_unfollow: Pubkey) -> ProgramResult {
        let account_info_iter = &mut accounts.iter();
        let user_account_info = next_account_info(account_info_iter)?;

        let mut current_data = user_account_info.data.borrow_mut();

        let follower_count = u16::from_le_bytes([current_data[0], current_data[1]]) as usize;
        let total_len = computer_profile_number(follower_count);

        // 继续使用try_from_slice
        let mut user_profile = match UserProfile::try_from_slice(&current_data[..total_len]) {
            Ok(profile) => profile,
            Err(e) => {
                msg!("try_from_slice 失败: {:?}", e);
                return Err(ProgramError::InvalidAccountData);
            }
        };
        user_profile.unfollow(user_to_unfollow);

        user_profile.serialize(&mut &mut user_account_info.data.borrow_mut()[..])?;
        msg!("User unfollowed successfully.");
        Ok(())
    }

    fn query_followers(accounts: &[AccountInfo]) -> ProgramResult {
        let account_info_iter = &mut accounts.iter();
        let user_account_info = next_account_info(account_info_iter)?;

        msg!("pda:{:?}", user_account_info.key);

        let mut current_data = user_account_info.data.borrow();

        let follower_count = u16::from_le_bytes([current_data[0], current_data[1]]) as usize;
        let total_len = computer_profile_number(follower_count);

        msg!("follower_count:{:?}", follower_count);
        msg!("total_len:{:?}", total_len);

        // 继续使用try_from_slice
        let mut user_profile = match UserProfile::try_from_slice(&current_data[..total_len]) {
            Ok(profile) => profile,
            Err(e) => {
                msg!("try_from_slice 失败: {:?}", e);
                return Err(ProgramError::InvalidAccountData);
            }
        };
        msg!("Followers user:");
        msg!(" user - {:?}", &user_profile);

        Ok(())
    }

    fn post_content(
        program_id: &Pubkey,
        accounts: &[AccountInfo],
        content: String,
    ) -> ProgramResult {
        
        let account_info_iter = &mut accounts.iter();
        let user_account_info = next_account_info(account_info_iter)?;
        let user_post_pda = next_account_info(account_info_iter)?;  // 帖子计数账户
        let new_post_pda = next_account_info(account_info_iter)?;   // 新建的帖子内容账户
        let system_program = next_account_info(account_info_iter)?;

        let clock = Clock::get()?;
        let timestamp = clock.unix_timestamp as u64;

        // 1. 读取当前帖子计数
        let mut user_post = try_from_slice_unchecked::<UserPost>(&user_post_pda.data.borrow())?;
        
        // 2. 获取当前 count（新帖子的索引）
        let mut current_count = user_post.get_count();
        
        current_count = current_count + 1;
        // 3. 计算应该创建的新帖子PDA
        let (expected_pda, bump_seed) = Pubkey::find_program_address(
            &[
                user_account_info.key.as_ref(),
                b"post",
                &current_count.to_le_bytes(),  // 使用当前计数作为种子
            ],
            program_id,
        );
        
        // 4. 验证传入的 new_post_pda 是否正确
        if expected_pda != *new_post_pda.key {
            msg!("错误的帖子PDA地址。期望: {:?}, 实际: {:?}", expected_pda, new_post_pda.key);
            return Err(ProgramError::InvalidArgument);
        }
        
        // 5. 增加帖子计数
        user_post.add_post();
        user_post.serialize(&mut *user_post_pda.try_borrow_mut_data()?)?;
        
        msg!("正在创建帖子 #{}", current_count);
        msg!("帖子PDA地址: {:?}", expected_pda);

        let rent = Rent::get()?;
        let post = Post::new(content, timestamp);
        let space = borsh::to_vec(&post).unwrap().len();
        let lamports = rent.minimum_balance(space);

        // 6. 创建新帖子账户
        let create_account_ix = system_instruction::create_account(
            user_account_info.key,
            &expected_pda,
            lamports,
            space as u64,
            program_id,
        );

        invoke_signed(
            &create_account_ix,
            &[
                user_account_info.clone(),
                new_post_pda.clone(),
                system_program.clone(),
            ],
            &[&[
                user_account_info.key.as_ref(),
                b"post",
                &current_count.to_le_bytes(),
                &[bump_seed],
            ]],
        )?;

        // 7. 存储帖子内容
        post.serialize(&mut *new_post_pda.try_borrow_mut_data()?)?;

        msg!("帖子创建成功: {:?}", post);
        Ok(())
    }

    fn query_posts(accounts: &[AccountInfo]) -> ProgramResult {
        let account_info_iter = &mut accounts.iter();
        let pda_account = next_account_info(account_info_iter)?;
        let post_pda_account = next_account_info(account_info_iter)?;

        let user_post = try_from_slice_unchecked::<UserPost>(&pda_account.data.borrow())?;

        msg!("Posts:{:?}", user_post);

        let post = try_from_slice_unchecked::<Post>(&post_pda_account.data.borrow())?;
        msg!(" - {} at {}", post.content, post.timestamp);
        Ok(())
    }

    pub fn create_pda_account<'a>(
        program_id: &Pubkey,
        accounts: &'a [AccountInfo<'a>],
    ) -> Result<&'a AccountInfo<'a>, ProgramError> {
        let accounts_iter = &mut accounts.iter();
        let payer: &AccountInfo<'_> = next_account_info(accounts_iter)?;
        let pda_account = next_account_info(accounts_iter)?;
        let system_program = next_account_info(accounts_iter)?;

        let (pda, bump_seed) = Pubkey::find_program_address(&[payer.key.as_ref()], program_id);

        // 验证PDA地址正确
        if pda != *pda_account.key {
            return Err(ProgramError::InvalidArgument);
        }

        let rent = Rent::get()?;
        let lamports = rent.minimum_balance(Mint::LEN);

        // 创建账户指令
        let create_account_ix = system_instruction::create_account(
            payer.key,
            pda_account.key,
            lamports,
            Mint::LEN as u64,
            program_id,
        );

        // 通过带签名的调用创建账户
        invoke_signed(
            &create_account_ix,
            &[payer.clone(), pda_account.clone(), system_program.clone()],
            &[&[payer.key.as_ref(), &[bump_seed]]],
        )?;

        Ok(pda_account)
    }
}

fn bytes_to_u16(bytes: &[u8]) -> Option<u16> {
    if bytes.len() != 2 {
        return None; // 确保输入是16字节
    }
    let mut array = [0u8; 2];
    array.copy_from_slice(bytes); // 将切片复制到固定大小的数组
    Some(u16::from_le_bytes(array)) // 或者使用 from_be_bytes 进行大端序转换
}

// 计算拆分数据
fn computer_profile_number(pubkey_count: usize) -> usize {
    return USER_PROFILE_SIZE + pubkey_count * PUBKEY_SIZE;
}

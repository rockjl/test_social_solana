use solana_program::pubkey::Pubkey;

use borsh::{BorshDeserialize, BorshSerialize, to_vec, from_slice};

#[derive(BorshSerialize, BorshDeserialize, Debug, PartialEq)]
pub enum SocialInstruction {
    InitializeUser{seed_type: String},
    FollowUser { user_to_follow: Pubkey },
    UnFollowUser { user_to_unfollow: Pubkey },
    PostContent { content: String },
    QueryFollowers,
    QueryPosts,
}

pub fn pack<T: BorshSerialize>(instruction: &T) -> Result<Vec<u8>, std::io::Error> {
    let data = to_vec(instruction)?;
    Ok(data)
}

pub fn unpack<T: BorshDeserialize>(data: &[u8]) -> Result<T, std::io::Error> {
    let instruction = from_slice::<T>(data)?;
    Ok(instruction)
}